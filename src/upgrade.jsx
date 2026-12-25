import React from "react";

export function Thread({ o, role, send, busy }) {
  const active = ["Assigned", "Picked up"].includes(o.status);
  return (
    <>
      {o.handoff && (
        <p>
          Delivery code · <strong>{o.handoff}</strong> — share only when your
          food arrives.
        </p>
      )}
      {["customer", "rider", "admin"].includes(role) &&
        ["support", "chat"].map((kind) => {
          const help = kind === "support";
          if (help ? role === "rider" : role === "admin" || !active)
            return null;
          const messages = o.messages.filter((x) => x.kind === kind);
          if (role === "admin" && !messages.length) return null;
          return (
            <details className="thread" key={kind}>
              <summary>
                {help ? "Order support" : "Delivery chat"} · {messages.length}
              </summary>
              {messages.map((x) => (
                <p key={x.id}>
                  <b>{x.role}</b> {x.body}
                </p>
              ))}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const field = e.currentTarget.elements.note;
                  const body = field.value.trim();
                  if (body)
                    send("note", { id: o.id, kind, body }, () => {
                      field.value = "";
                    });
                }}
              >
                <input
                  name="note"
                  aria-label={kind}
                  maxLength={400}
                  required
                  placeholder={
                    help
                      ? "Describe the issue or reply"
                      : "Message about this delivery"
                  }
                />
                <button disabled={busy} className="outline">
                  Send
                </button>
              </form>
            </details>
          );
        })}
    </>
  );
}
export function Operations({ orders }) {
  const count = (s) => orders.filter((o) => s.includes(o.status)).length;
  return (
    <section className="panel">
      <h3>Dispatch overview</h3>
      <p>
        {count(["Placed"])} new · {count(["Preparing"])} preparing ·{" "}
        {count(["Ready"])} waiting for riders ·{" "}
        {count(["Assigned", "Picked up"])} on the way
      </p>
      {orders
        .filter(
          (o) =>
            o.messages?.filter((x) => x.kind === "support").at(-1)?.role ===
            "customer",
        )
        .map((o) => (
          <a key={o.id} href={"#order-" + o.id}>
            Reply to #{o.id} ·{" "}
          </a>
        ))}
    </section>
  );
}
