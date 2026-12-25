import React, { useState, useEffect, useRef } from "react";
import { RealtimeClient } from "@supabase/realtime-js";
const rupees = (n) => "₹" + n.toLocaleString("en-IN");
const values = (e) => Object.fromEntries(new FormData(e.currentTarget));

export function useAlerts(data, refresh, message) {
  const latest = useRef(refresh);
  latest.current = refresh;
  const channel = data?.channel;
  useEffect(() => {
    if (!channel) return;
    const socket = new RealtimeClient(
      "wss://tmhuesccclltoygaqlbf.supabase.co/realtime/v1",
      { params: { apikey: "sb_publishable_kQeSJWxziYfwdD_6acJzGw_Wcrsu887" } },
    );
    const room = socket.channel(channel);
    let timer;
    room
      .on("broadcast", { event: "refresh" }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => latest.current(), 200);
      })
      .subscribe();
    return () => {
      clearTimeout(timer);
      socket.removeChannel(room);
      socket.disconnect();
    };
  }, [channel]);
  const previous = useRef(null);
  useEffect(() => {
    const before = previous.current;
    previous.current = data;
    if (!data?.user || before?.user?.id !== data.user.id) return;
    const old = new Map(before.orders.map((o) => [o.id, o.status]));
    for (const o of data.orders) {
      if (old.get(o.id) === o.status) continue;
      message("Order #" + o.id + " · " + o.status);
      window.BiteAlerts?.notifyOrder(o.id, o.status);
    }
  }, [data]);
}

export function CodeLogin({ purpose, send, busy, nav, pop }) {
  const [email, setEmail] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fields = values(e);
        if (!email)
          send("request_code", { email: fields.email, purpose }, () =>
            setEmail(fields.email),
          );
        else
          send("verify_code", { ...fields, email, purpose }, () => nav("home"));
      }}
    >
      <h2>{purpose === "reset" ? "Reset password" : "Email sign-in"}</h2>
      {email ? (
        <>
          <p>
            If {email} has an account, check your inbox for a six-digit code. It
            expires in ten minutes.
          </p>
          <label>
            Email code
            <input
              name="code"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              inputMode="numeric"
              required
            />
          </label>
          {purpose === "reset" && (
            <label>
              New password
              <input
                type="password"
                autoComplete="new-password"
                name="password"
                required
                minLength={8}
              />
            </label>
          )}
        </>
      ) : (
        <label>
          Email
          <input name="email" type="email" required />
        </label>
      )}
      <button className="primary" disabled={busy}>
        {email ? "Verify and sign in" : "Send code"}
      </button>
      <button
        type="button"
        onClick={() => (email ? setEmail("") : pop("login"))}
      >
        Back
      </button>
    </form>
  );
}

export function Addresses({ data, send, areas, area, back, busy }) {
  return (
    <>
      <h2>Saved addresses</h2>
      {(data.addresses ?? []).map((a) => (
        <div className="row panel" key={a.id}>
          <div>
            <b>{a.label}</b>
            <p>
              {a.street} · {a.area}
            </p>
            <p>{a.phone}</p>
          </div>
          <button onClick={() => send("remove_address", { id: a.id })}>
            Remove
          </button>
        </div>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = e.currentTarget;
          send("address", values(e), () => f.reset());
        }}
      >
        <label>
          Label
          <input
            name="label"
            placeholder="Home or Work"
            required
            maxLength={32}
          />
        </label>
        <p>Reuse a label to update that address.</p>
        <label>
          Locality
          <select name="area" defaultValue={area}>
            {areas.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
        <label>
          Flat, building and street
          <input name="street" required maxLength={180} />
        </label>
        <label>
          Mobile number
          <input type="tel" name="phone" required pattern="[0-9]{10}" />
        </label>
        <button disabled={busy} className="primary">
          Save address
        </button>
        <button type="button" onClick={back}>
          Back to account
        </button>
      </form>
    </>
  );
}

export function Apply({ data, areas, categories, send, busy, back }) {
  const [kind, choose] = useState("restaurant");
  if ((data.applications ?? []).length)
    return (
      <>
        <h2>Application pending</h2>
        <p>After approval, sign in again to open your partner dashboard.</p>
        <button onClick={back}>Back</button>
      </>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send("apply", values(e));
      }}
    >
      <h2>Become a partner</h2>
      <p>
        Use a fresh account with no orders. Once approved, this account will be
        for partner work only.
      </p>
      <label>
        Partner type
        <select
          name="kind"
          value={kind}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="restaurant">Restaurant</option>
          <option value="rider">Delivery rider</option>
        </select>
      </label>
      <label>
        {kind === "restaurant" ? "Restaurant name" : "Full name"}
        <input name="title" required maxLength={70} />
      </label>
      <label>
        Locality
        <select name="area">
          {areas.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
      </label>
      {kind === "restaurant" ? (
        <label>
          Cuisine
          <select name="category">
            {categories.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
      ) : (
        <input type="hidden" name="category" value="Delivery" />
      )}
      <label>
        Mobile number
        <input type="tel" name="phone" pattern="[0-9]{10}" required />
      </label>
      <button className="primary" disabled={busy}>
        Submit application
      </button>
      <button type="button" onClick={back}>
        Back
      </button>
    </form>
  );
}

export function Applications({ data, send, busy }) {
  if (!(data.applications ?? []).length)
    return <p>No pending partner applications.</p>;
  return (data.applications ?? []).map((a) => (
    <section className="panel" key={a.uid}>
      <h3>{a.title}</h3>
      <p>
        {a.kind} · {a.area} · {a.category}
      </p>
      <p>
        {data.accounts.find((u) => u.id === a.uid)?.email} · {a.phone}
      </p>
      <div className="buttons">
        {["approve", "reject"].map((decision) => (
          <button
            key={decision}
            className={decision === "approve" ? "primary" : "outline"}
            disabled={busy}
            onClick={() => {
              if (confirm(decision + " " + a.title + "?"))
                send("review_partner", { id: a.uid, decision });
            }}
          >
            {decision === "approve" ? "Approve" : "Reject"}
          </button>
        ))}
      </div>
    </section>
  ));
}

export function Analytics({ orders }) {
  const fmt = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const days = Array.from({ length: 7 }, (_, i) =>
    fmt.format(Date.now() - (6 - i) * 86400000),
  );
  const series = days.map((day) =>
    orders.filter(
      (o) => o.status === "Delivered" && fmt.format(o.created * 1000) === day,
    ),
  );
  const gross = (rows) => rows.reduce((sum, o) => sum + o.subtotal, 0);
  const all = series.flat(),
    max = Math.max(1, ...series.map(gross));
  const net = all.reduce(
    (sum, o) =>
      sum + Math.round((o.subtotal * o.commission) / 100) - o.discount,
    0,
  );
  return (
    <section className="panel chart">
      <h2>Food sales · 7 days</h2>
      <p>Delivered orders by order date, India time. Excludes delivery fees.</p>
      <div className="stats">
        {[
          ["Gross sales", rupees(gross(all))],
          ["Net commission", rupees(net)],
          ["Average order", rupees(Math.round(gross(all) / (all.length || 1)))],
        ].map(([k, v]) => (
          <section key={k}>
            <small>{k}</small>
            <h3>{v}</h3>
          </section>
        ))}
      </div>
      {series.map((rows, i) => (
        <div className="barline" key={days[i]}>
          <span>{days[i].split(" ").slice(0, 2).join(" ")}</span>
          <div>
            <i style={{ width: (gross(rows) * 100) / max + "%" }} />
          </div>
          <b>{rupees(gross(rows))}</b>
        </div>
      ))}
      {!all.length && <p>Delivered orders will appear here.</p>}
    </section>
  );
}

export function Pay({ o, send, busy }) {
  const [url, set] = useState("");
  const leftForPayment = useRef(false);
  useEffect(() => {
    function verifyOnReturn() {
      if (
        document.visibilityState === "visible" &&
        leftForPayment.current &&
        !busy
      ) {
        leftForPayment.current = false;
        send("verify_payment", { id: o.id });
      }
    }
    document.addEventListener("visibilitychange", verifyOnReturn);
    window.addEventListener("focus", verifyOnReturn);
    return () => {
      document.removeEventListener("visibilitychange", verifyOnReturn);
      window.removeEventListener("focus", verifyOnReturn);
    };
  }, [busy, send, o.id]);
  return (
    <div className="buttons filters">
      {url ? (
        <a
          href={url}
          onClick={() => {
            leftForPayment.current = true;
          }}
        >
          Open Razorpay ↗
        </a>
      ) : (
        <button
          className="primary"
          disabled={busy}
          onClick={() => send("pay", { id: o.id }, (v) => set(v.url))}
        >
          Get payment link
        </button>
      )}
      <button
        disabled={busy}
        onClick={() => send("verify_payment", { id: o.id })}
      >
        Verify payment
      </button>
      <button
        disabled={busy}
        onClick={() =>
          confirm("Cancel this test checkout?") &&
          send("cancel_payment", { id: o.id })
        }
      >
        Cancel test
      </button>
    </div>
  );
}
export function Tracking({ o, api, enabled }) {
  const [image, set] = useState(null);
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    api("map", { id: o.id })
      .then((v) => {
        if (current) set(v.image);
      })
      .catch(() => {
        if (current) set(null);
      });
    return () => {
      current = false;
    };
  }, [enabled, o.id, o.updated]);
  return (
    <section>
      {image && <img width="100%" alt="Latest rider position" src={image} />}
      <a
        href={"https://maps.google.com/?q=" + o.lat + "," + o.lng}
        target="_blank"
        rel="noreferrer"
      >
        Track on Google Maps ↗
      </a>
      {o.address && (
        <p>
          <a
            href={
              "https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=" +
              o.lat +
              "," +
              o.lng +
              "&destination=" +
              encodeURIComponent(o.address + ", Bhubaneswar, India")
            }
            target="_blank"
            rel="noreferrer"
          >
            Check road route & ETA in Maps ↗
          </a>
        </p>
      )}
      <p>Last GPS update · {new Date(o.updated * 1000).toLocaleTimeString()}</p>
    </section>
  );
}
