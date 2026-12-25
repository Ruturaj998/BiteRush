import assert from "node:assert/strict";
async function go(role, action = "state", p) {
  const res = await fetch("http://127.0.0.1:5197/api/" + action, {
    method: p ? "POST" : "GET",
    headers: { "X-BiteRush": "web", "X-Demo-Role": encodeURIComponent(role) },
    body: JSON.stringify(p),
  });
  const data = await res.json();
  if (data.error) throw Error(data.error);
  return data;
}
let { menu } = await go("Customer");
let item = menu.find((x) => x.shop === 1);
let { id } = await go("Customer", "order", {
  key: "v13-" + crypto.randomUUID(),
  shop: 1,
  items: [{ id: item.id, qty: 1 }],
  address: "Demo, Patia",
  phone: "0000000000",
  total: item.price + 35,
  payment: "Test payment",
});
await go("Shop 1", "status", { id, next: "Preparing" });
await go("Rider", "dispatch", { enabled: true });
await go("Shop 1", "status", { id, next: "Ready" });
await go("Rider", "note", { id, kind: "chat", body: "At the gate" });
await go("Rider", "status", { id, next: "Picked up", handoff: true });
const order = (await go("Customer")).orders[0];
assert.match(order.handoff, /^\d{6}$/);
assert.equal(order.messages[0].body, "At the gate");
await go("Rider", "status", { id, next: "Delivered", code: order.handoff });
assert.equal((await go("Admin")).orders[0].status, "Delivered");
console.log("Full demo flow PASS");
