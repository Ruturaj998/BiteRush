import { execFileSync } from "node:child_process";
import {
  existsSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  mkdtempSync,
} from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { resolve, join } from "node:path";
import { build } from "vite";
import { randomBytes } from "node:crypto";

const local = resolve(".local-android");
mkdirSync(local, { recursive: true });
const sdk = process.env.ANDROID_HOME || local;
const java =
  process.env.JAVA_HOME ||
  join(local, readdirSync(local).find((n) => n.startsWith("jdk-")) || "jdk");
const bt =
  process.env.BITE_BUILD_TOOLS ||
  (existsSync(join(local, "android-15"))
    ? join(local, "android-15")
    : join(sdk, "build-tools", "35.0.0"));
const platform = existsSync(join(local, "android-35/android.jar"))
  ? join(local, "android-35/android.jar")
  : join(sdk, "platforms/android-35/android.jar");
const run = (exe, ...args) => execFileSync(exe, args, { stdio: "inherit" });
const j = (cmd, ...args) => run(join(java, "bin", cmd + ".exe"), ...args);
const tool = (cmd, ...args) => run(join(bt, cmd + ".exe"), ...args);
const work = mkdtempSync(join(local, "build-"));
const assets = join(work, "www");
const classes = join(work, "classes");
mkdirSync(classes);
await build({
  mode: "android",
  build: { outDir: assets, assetsDir: "", target: "chrome105" },
});
const db = new DatabaseSync(":memory:");
for (const f of ["schema.sql", "seed.sql"]) db.exec(readFileSync(f, "utf8"));
writeFileSync(
  join(assets, "catalog.json"),
  JSON.stringify({
    shops: db.prepare("SELECT * FROM shops WHERE approved=1").all(),
    menu: db
      .prepare(
        "SELECT * FROM menu WHERE available=1 AND shop IN (SELECT id FROM shops WHERE approved=1)",
      )
      .all(),
  }),
);
db.close();
const resources = join(work, "resources.zip");
const raw = join(work, "unsigned.apk");
const aligned = join(work, "aligned.apk");
tool("aapt2", "compile", "--dir", "android/res", "-o", resources);
tool(
  "aapt2",
  "link",
  "-I",
  platform,
  "--manifest",
  "android/AndroidManifest.xml",
  "-A",
  assets,
  "-o",
  raw,
  resources,
);
j(
  "javac",
  "-encoding",
  "UTF-8",
  "-source",
  "8",
  "-target",
  "8",
  "-bootclasspath",
  join(bt, "core-lambda-stubs.jar") + ";" + platform,
  "-d",
  classes,
  "android/src/MainActivity.java",
);
const jar = join(work, "app.jar");
j("jar", "cf", jar, "-C", classes, ".");
j(
  "java",
  "-cp",
  join(bt, "lib/d8.jar"),
  "com.android.tools.r8.D8",
  "--min-api",
  "26",
  "--lib",
  platform,
  "--output",
  work,
  jar,
);
j("jar", "uf", raw, "-C", work, "classes.dex");
tool("zipalign", "-f", "-p", "4", raw, aligned);
const key = join(local, "demo.p12"),
  pass = join(local, "demo.pass");
if (!existsSync(key)) {
  writeFileSync(pass, randomBytes(32).toString("hex"));
  j(
    "keytool",
    "-genkeypair",
    "-keystore",
    key,
    "-alias",
    "biterush",
    "-keyalg",
    "RSA",
    "-keysize",
    "3072",
    "-validity",
    "3650",
    "-dname",
    "CN=BiteRush Local Demo",
    "-storepass:file",
    pass,
  );
}
const apk = resolve("BiteRush.apk");
const signer = (...args) =>
  j("java", "-jar", join(bt, "lib/apksigner.jar"), ...args);
signer("sign", "--ks", key, "--ks-pass", "file:" + pass, "--out", apk, aligned);
signer("verify", "--verbose", apk);

tool("zipalign", "-c", "4", apk);
console.log(apk);
