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
import { resolve, join, delimiter } from "node:path";
import { build } from "vite";
import { randomBytes } from "node:crypto";

const local = resolve(".local-android");
mkdirSync(local, { recursive: true });
const preview = process.argv.includes("--preview");
const windows = process.platform === "win32";
const suffix = windows ? ".exe" : "";
const keyName = preview ? "preview" : "demo";
const key = join(local, keyName + ".p12"),
  pass = join(local, keyName + ".pass");
if (!preview && (!existsSync(key) || !existsSync(pass)))
  throw Error(
    "Restore the original signing files, or use npm run android:preview for a separate test install.",
  );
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
const j = (cmd, ...args) => {
  const exe = join(java, "bin", cmd + suffix);
  if (existsSync(exe)) return run(exe, ...args);
  const modules = {
    javac: "jdk.compiler/com.sun.tools.javac.Main",
    jar: "jdk.jartool/sun.tools.jar.Main",
  };
  if (modules[cmd]) return run("java", "-m", modules[cmd], ...args);
  return run(cmd, ...args);
};
const tool = (cmd, ...args) => run(join(bt, cmd + suffix), ...args);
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
const manifest = join(work, "AndroidManifest.xml");
const source = readFileSync("android/AndroidManifest.xml", "utf8");
writeFileSync(
  manifest,
  preview
    ? source
        .replace(
          'package="in.biterush.mobile"',
          'package="in.biterush.preview"',
        )
        .replace(
          'android:name=".MainActivity"',
          'android:name="in.biterush.mobile.MainActivity"',
        )
        .replace('android:label="BiteRush"', 'android:label="BiteRush Preview"')
    : source,
);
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
  manifest,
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
  join(bt, "core-lambda-stubs.jar") + delimiter + platform,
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

if (preview && !existsSync(key) && !existsSync(pass)) {
  writeFileSync(pass, randomBytes(32).toString("hex"), { mode: 0o600 });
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
const apk = resolve(preview ? "BiteRush-Preview.apk" : "BiteRush.apk");
const signer = (...args) =>
  j("java", "-jar", join(bt, "lib/apksigner.jar"), ...args);
signer("sign", "--ks", key, "--ks-pass", "file:" + pass, "--out", apk, aligned);
signer("verify", "--verbose", apk);

tool("zipalign", "-c", "4", apk);
console.log(apk);
