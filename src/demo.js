// Packaged Android demo only. No live tokens, contact data or payments.
const steps = [
  "Placed",
  "Preparing",
  "Ready",
  "Assigned",
  "Picked up",
  "Delivered",
];
let catalog;
export async function demo(path, body) {
  if (!catalog) catalog = await fetch("/catalog.json").then((r) => r.json());
  const orders = JSON.parse(localStorage.getItem("demo-orders") || "[]");
  const now = Math.floor(Date.now() / 1000);
  for (const o of orders) {
    if (o.status === "Cancelled") continue;
    const index = Math.min(5, Math.max(0, Math.floor((now - o.created) / 12)));
    o.events = steps.slice(0, index + 1).map((status) => ({ status }));
    o.status = steps[index];
  }
  if (path === "state") {
    const reviews = orders
      .filter((o) => o.rating)
      .map(({ shop, rating, review }) => ({ shop, rating, review }));
    const shops = catalog.shops.map((s) => {
      const ratings = reviews.filter((r) => r.shop === s.id);
      return {
        ...s,
        ratings: ratings.length,
        stars: ratings.length
          ? +(
              ratings.reduce((n, r) => n + r.rating, 0) / ratings.length
            ).toFixed(1)
          : null,
      };
    });
    return {
      ...catalog,
      shops,
      orders,
      reviews,
      user: { id: 1, name: "Guest", role: "customer" },
    };
  }
  if (path === "order") {
    if (orders.some((o) => o.key === body.key)) return {};
    const shop = catalog.shops.find((s) => s.id === body.shop);
    const items = body.items.map((i) => ({
      ...catalog.menu.find((m) => m.id === i.id),
      qty: i.qty,
    }));
    const subtotal = items.reduce((n, m) => n + m.price * m.qty, 0);
    orders.unshift({
      id: (orders[0]?.id ?? 0) + 1,
      created: now,
      key: body.key,
      shop: shop.id,
      restaurant: shop.name,
      area: shop.area,
      items,
      subtotal,
      fee: 35,
      discount: subtotal + 35 - body.total,
      payment: "Simulation",
      status: "Placed",
    });
  } else {
    const order = orders.find((o) => o.id === body.id);
    if (
      path === "status" &&
      order?.status === "Placed" &&
      body.next === "Cancelled"
    ) {
      order.status = "Cancelled";
      order.events.push({ status: "Cancelled" });
    } else if (path === "rate" && order?.status === "Delivered") {
      order.rating = body.rating;
      order.review = body.review;
    } else throw Error("This demo order has changed. Check your orders.");
  }
  localStorage.setItem("demo-orders", JSON.stringify(orders.slice(0, 30)));
  return {};
}
