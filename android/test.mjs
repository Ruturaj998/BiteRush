import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
const apk = process.argv.includes("--preview")
  ? "BiteRush-Preview.apk"
  : "BiteRush.apk";
const win = process.platform === "win32";
const tmp = mkdtempSync(".local-android/test-");
const entries = execFileSync(
  win ? "tar.exe" : "unzip",
  win ? ["-tf", apk] : ["-Z1", apk],
  {
    encoding: "utf8",
  },
)
  .split(/\r?\n/)
  .filter((s) => s.startsWith("assets/"));
assert.ok(entries.every((s) => /^assets\/[\w.-]+$/.test(s)));
execFileSync(
  win ? "tar.exe" : "unzip",
  win
    ? ["-xf", apk, "-C", tmp, ...entries]
    : ["-q", apk, ...entries, "-d", tmp],
);
const browser = await chromium.launch(
  process.env.CHROME
    ? { executablePath: process.env.CHROME }
    : { channel: "chrome" },
);
try {
  const page = await browser.newPage({
    viewport: { width: 360, height: 800 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(6000);
  await page.clock.setFixedTime(new Date());
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (
      process.argv.includes("--online") &&
      url.href ===
        "https://tmhuesccclltoygaqlbf.supabase.co/functions/v1/biterush"
    )
      return route.continue();
    const file =
      "assets" + (url.pathname === "/" ? "/index.html" : url.pathname);
    if (
      url.hostname !== "appassets.androidplatform.net" ||
      !entries.includes(file)
    ) {
      errors.push(file);
      return route.abort();
    }
    return route.fulfill({ path: join(tmp, file) });
  });
  await page.goto("https://appassets.androidplatform.net/?offline");
  await page.getByText("Offline demo", { exact: true }).waitFor();
  await page.getByText("Dum & Spice", { exact: true }).first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.screenshot({ path: ".local-android/home.png" });
  await page.getByText("Dum & Spice", { exact: true }).first().click();
  await page.getByRole("button", { name: "Add", exact: true }).first().click();
  await page.locator(".bag").click();
  await page.getByText(/Apply RUSH20/).click();
  await page.getByText(/Simulate order.*235/).click();
  await page.getByText("Placed", { exact: true }).first().waitFor();
  assert.equal(await page.evaluate(() => window.biteBack()), true);
  await page.reload();
  await page.getByText("Orders", { exact: true }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByText("Cancelled", { exact: true }).first().waitFor();
  assert.deepEqual(errors, []);
  if (process.argv.includes("--online")) {
    await page.getByText("Go online", { exact: true }).click();
    await page.getByText("Online demo", { exact: true }).waitFor();
    await page
      .getByText("Dum & Spice", { exact: true })
      .first()
      .waitFor({ timeout: 25000 });
    await page
      .getByRole("button", { name: "Sign in", exact: true })
      .first()
      .click();
    const { readFileSync } = await import("node:fs");
    const password = readFileSync(".local-online.txt", "utf8")
      .split(/\r?\n/)
      .find((row) => row.startsWith("customer@bite.test "))
      .trim()
      .split(/\s+/)[1];
    await page.fill("[name=email]", "customer@bite.test");
    await page.fill("[name=password]", password);
    await page.locator("dialog .primary").click();
    await page
      .getByText("Ruturaj", { exact: true })
      .first()
      .click({ timeout: 25000 });
    await page.getByText("Sign out", { exact: true }).click();
    await page
      .getByRole("button", { name: "Sign in", exact: true })
      .first()
      .waitFor({ timeout: 20000 });
    assert.deepEqual(errors, []);
    console.log("APK live HTTPS catalog and login passed");
  }
  console.log(
    "APK assets: offline checkout, coupon, back, persistence and cancellation passed",
  );
} finally {
  await browser.close();
}
