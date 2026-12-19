import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
const url = "http://127.0.0.1:5194";
const password = readFileSync(".local-test.txt", "utf8")
  .trim()
  .split(" ")
  .at(-1);
async function client(role) {
  let cookie = "";
  async function call(action = "state", data, status = 200) {
    const res = await fetch(url + "/api/" + action, {
      headers: {
        cookie,
        "Content-Type": "application/json",
        "X-BiteRush": "web",
      },
      ...(data && { method: "POST", body: JSON.stringify(data) }),
    });
    const json = await res.json();
    assert.equal(res.status, status, action + ": " + json.error);
    if (res.headers.has("set-cookie"))
      cookie = res.headers.get("set-cookie").split(";")[0];
    return json;
  }
  if (role) await call("login", { email: role + "@bite.test", password });
  return call;
}
test("order, permissions, concurrent claims, tracking and review", async () => {
  const c = await client("customer"),
    s = await client("shop1"),
    other = await client("shop2"),
    r = await client("rider"),
    a = await client("admin");
  const body = {
    key: crypto.randomUUID(),
    shop: 1,
    items: [{ id: 1, qty: 1 }],
    coupon: "RUSH20",
    total: 235,
    phone: "9999999999",
    payment: "Cash on delivery",
    address: "Demo road, Patia",
  };
  await c("order", { ...body, total: 1 }, 400);
  const [{ id }, again] = await Promise.all([
    c("order", body),
    c("order", body),
  ]);
  assert.equal(id, again.id);
  assert.equal(
    (await other()).orders.some((o) => o.id === id),
    false,
  );
  await other("status", { id, next: "Preparing" }, 409);
  await c("commission", { value: 12 }, 403);
  await a("commission", { value: 10 });
  await c("address", {
    label: "Home",
    street: "Test road",
    area: "Patia",
    phone: "0000000000",
  });
  const address = (await c()).addresses[0];
  assert.equal(address.label, "Home");
  assert.deepEqual((await other()).addresses, []);
  await c("remove_address", { id: address.id });
  assert.deepEqual((await c()).addresses, []);
  const partner = await client();
  const account = {
    email: "partner@bite.test",
    password: crypto.randomUUID(),
    name: "Test partner",
  };
  await partner("register", account);
  const applicant = (await partner()).user.id;
  await partner("apply", {
    kind: "restaurant",
    title: "Test kitchen",
    category: "Pizza",
    area: "Patia",
    phone: "0000000000",
  });
  assert.equal((await a()).applications[0].uid, applicant);
  await partner("review_partner", { id: applicant, decision: "approve" }, 403);
  await a("review_partner", { id: applicant, decision: "approve" });
  assert.equal((await partner()).user, null);
  await partner("login", account);
  assert.equal((await partner()).user.role, "restaurant");
  await s("status", { id, next: "Preparing" });
  await s("status", { id, next: "Ready" });
  assert.equal((await r()).orders.find((o) => o.id === id).phone, null);
  const claims = await Promise.allSettled(
    [1, 2].map(() => r("status", { id, next: "Assigned" })),
  );
  assert.equal(claims.filter((x) => x.status === "fulfilled").length, 1);
  await r("status", { id, next: "Picked up" });
  await r("position", { id, lat: 20.25, lng: 85.86 });
  const order = async () => (await c()).orders.find((o) => o.id === id);
  assert.equal((await order()).lat, 20.25);
  await r("status", { id, next: "Delivered" });
  assert.equal((await order()).lat, null);
  assert.equal((await order()).events.length, 6);
  await c("rate", { id, rating: 5, review: "Test" });
  await c("logout", {});
  await c("order", body, 401);
});
test("desktop and mobile storefront, bag and checkout", async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(4500);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.addInitScript(() =>
      Object.defineProperty(crypto, "randomUUID", { value: undefined }),
    );
    await p.goto(url);
    await p.getByText("Dum & Spice", { exact: true }).first().waitFor();
    for (const width of [1280, 390]) {
      await p.setViewportSize({ width, height: 880 });
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({ path: ".local-" + width + ".jpg", quality: 80 });
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    }
    await p
      .getByRole("button", { name: "Sign in", exact: true })
      .first()
      .click();
    await p.fill("[name=email]", "customer@bite.test");
    await p.fill("[name=password]", password);
    await p.locator("dialog .primary").click();
    await p.getByText("Ruturaj", { exact: true }).first().waitFor();
    await p.getByLabel("Search", { exact: true }).fill("dum");
    await p.getByText("Dum & Spice", { exact: true }).first().click();
    await p.getByRole("button", { name: "Add", exact: true }).first().click();
    await p.locator(".bag").click();
    await p.fill("[name=address]", "Test location 22");
    await p.fill("[name=phone]", "9999999999");
    await p.getByText(/Place order/).click();
    await p.getByText("Placed", { exact: true }).first().waitFor();
    await p.context().clearCookies();
    await p
      .getByText("Restaurants near you", { exact: true })
      .or(p.getByText("Search results", { exact: true }))
      .first()
      .waitFor({ timeout: 12000 });
    await p
      .getByRole("button", { name: "Sign in", exact: true })
      .first()
      .waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
test("staff screens in separate mobile sessions", async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    for (const [role, tabs] of [
      ["shop1", ["Menu"]],
      ["admin", ["Users", "Restaurants", "Analytics", "Applications"]],
      ["rider", []],
    ]) {
      const page = await browser.newPage({
        viewport: { width: 375, height: 812 },
      });
      page.setDefaultTimeout(5000);
      await page.goto(url);
      await page
        .getByRole("button", { name: "Sign in", exact: true })
        .first()
        .click();
      await page.fill("[name=email]", role + "@bite.test");
      await page.fill("[name=password]", password);
      await page.locator("dialog .primary").click();
      await page.getByText(/WORKSPACE/).waitFor();
      for (const name of ["Orders", ...tabs]) {
        await page.getByRole("button", { name, exact: true }).click();
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          role + " " + name,
        );
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
test("signup, duplicate email, invalid credentials and rate limiting", async () => {
  const call = await client();
  const body = {
    email: crypto.randomUUID() + "@bite.test",
    name: "Demo",
    password: crypto.randomUUID(),
  };
  await call("register", body);
  assert.equal((await call()).user.role, "customer");
  await call("logout", {});
  await call("register", body, 409);
  await call("login", { ...body, email: "absent@bite.test" }, 401);
  await call("login", { ...body, password: "wrong-pass" }, 401);
  await call("login", body);
  const results = [];
  for (let i = 0; i < 21; i++) {
    const res = await fetch(url + "/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-BiteRush": "web" },
      body: "{}",
    });
    results.push(res.status);
  }
  assert.ok(results.includes(400));
  assert.equal(results.at(-1), 429);
  await call("logout", {});
});
