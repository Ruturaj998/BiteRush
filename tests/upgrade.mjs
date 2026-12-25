import { chromium } from "playwright-core";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import assert from "node:assert/strict";
const db = new DatabaseSync(":memory:");
for (const f of ["schema.sql", "seed.sql"]) db.exec(readFileSync(f, "utf8"));
const shops = db.prepare("select * from shops where approved=1").all();
const menu = db.prepare("select * from menu where available=1").all();
const item = menu.find((m) => m.shop === 1);
const state = {
  shops,
  menu,
  user: { id: 1, role: "customer", name: "Demo" },
  reviews: [],
  addresses: [],
  orders: [
    {
      id: 99,
      restaurant: shops[0].name,
      shop: 1,
      status: "Delivered",
      events: [],
      items: [{ ...item, qty: 2 }],
      subtotal: item.price * 2,
      discount: 0,
      fee: 35,
      created: 1800000000,
    },
  ],
};
const server = createServer((req, res) => {
  if (req.url === "/api/state") return res.end(JSON.stringify(state));
  const file = req.url === "/" ? "/index.html" : req.url;
  if (file.includes("..") || !/^\/[\w./-]+$/.test(file)) return res.end();
  try {
    const content = readFileSync("dist" + file);
    res.setHeader(
      "Content-Type",
      file.endsWith(".js")
        ? "text/javascript"
        : file.endsWith(".css")
          ? "text/css"
          : file.endsWith(".html")
            ? "text/html"
            : "application/octet-stream",
    );
    res.end(content);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
server.listen(0, "127.0.0.1");
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(30000);
  page.on("pageerror", console.error);
  await page.goto("http://127.0.0.1:" + server.address().port);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await click("Dark mode");
  await page.reload();
  await page.locator("body.night").waitFor();
  await page.getByLabel("Dish budget").selectOption("150");
  await click("Veg dishes");
  await click("Reset filters");
  await click("Orders");
  await click("Order again");
  await page.locator("dialog[open]").waitFor();
  assert.equal(
    await page.evaluate(
      (id) => JSON.parse(localStorage.getItem("br-bag"))[id],
      item.id,
    ),
    2,
  );
  console.log("Mobile smoke PASS");
} finally {
  await browser.close();
  server.close();
}
