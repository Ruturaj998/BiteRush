import { Thread, Operations } from "./upgrade";
import React, { useState as use, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ShoppingBag,
  Bike,
  Search,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Utensils,
  MapPin,
  UserRound,
  Heart,
  Star,
  Clock,
  ArrowRight,
  Plus,
  Minus,
  X,
  LogOut,
  PackageCheck,
  Navigation,
  SlidersHorizontal,
  Check,
  Flame,
  Store,
} from "lucide-react";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/dm-sans/latin-600.css";
import "@fontsource/dm-sans/latin-700.css";
import "@fontsource/archivo-black/latin-400.css";
import "./style.css";
import {
  useAlerts,
  Addresses,
  Apply,
  Applications,
  Analytics,
  CodeLogin,
  Pay,
  Tracking,
} from "./features";
const categories = [
  "Biryani",
  "Burgers",
  "Pizza",
  "South Indian",
  "North Indian",
  "Momos",
  "Desserts",
  "Healthy",
  "Chinese",
];
const areas = ["Patia", "Saheed Nagar", "Chandrasekharpur"];
const terminal = ["Cancelled", "Declined", "Delivered"];
const rupees = (n) => "₹" + n.toLocaleString("en-IN");
const cash = (o) => Math.round((o.subtotal * o.commission) / 100);
function Photo({ id, cls = "" }) {
  return (
    <div className={"photo " + cls}>
      <img
        src="/food.png"
        alt=""
        style={{
          left: -(id % 3) * 100 + "%",
          top: 0,
          transform: "translateY(" + (-Math.floor(id / 3) * 100) / 3 + "%)",
        }}
      />
    </div>
  );
}
function Logo() {
  return (
    <span className="logo">
      <Flame size={31} strokeWidth={2.5} fill="currentColor" />
      BiteRush
    </span>
  );
}
const android = import.meta.env.MODE === "android";
const offlineDemo =
  android && new URLSearchParams(location.search).has("offline");
async function api(path, body) {
  if (offlineDemo) return (await import("./demo")).demo(path, body);
  if (android) {
    const response = await fetch(
      "https://tmhuesccclltoygaqlbf.supabase.co/functions/v1/biterush",
      {
        method: "POST",
        credentials: "omit",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          "X-Bite-Session": sessionStorage.getItem("bite-session") || "",
        },
        body: JSON.stringify({ action: path, p: body || {} }),
        signal: AbortSignal.timeout(20000),
      },
    );
    const result = await response.json();
    if (!response.ok || result.error)
      throw Error(result.error || "Please retry.");
    if (result.token) sessionStorage.setItem("bite-session", result.token);
    if (path === "logout") sessionStorage.removeItem("bite-session");
    return result;
  }
  const r = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-BiteRush": "web" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  if (!r.ok) {
    const v = await r.json().catch(() => ({}));
    throw Error(v.error || "Request failed. Please retry.");
  }
  return r.json();
}
function Modal({ children, close }) {
  const ref = useRef();
  useEffect(() => {
    ref.current.showModal();
    return () => ref.current?.close();
  }, []);
  return (
    <dialog ref={ref} onCancel={close}>
      <button aria-label="Close" className="close" onClick={close}>
        <X />
      </button>
      {children}
    </dialog>
  );
}
const stored = (key, initial) => {
  const [v, set] = use(
    () =>
      JSON.parse(
        localStorage.getItem(offlineDemo ? "demo-" + key : key) ?? "null",
      ) ?? initial,
  );
  return [
    v,
    (x) => {
      localStorage.setItem(
        offlineDemo ? "demo-" + key : key,
        JSON.stringify(x),
      );
      set(x);
    },
  ];
};
function requestKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
function App() {
  const [dark, toggle] = stored("br-night", false);
  useEffect(() => {
    document.body.classList.toggle("night", dark);
  }, [dark]);
  const [budget, limit] = use(""),
    [rated, rateOnly] = use(false),
    [veg, vegOnly] = use(false);
  const matches = (m) =>
    (!veg || m.veg) && (!budget || m.price <= Number(budget));
  const [data, set] = use(null),
    [screen, go] = use("home"),
    [panel, pop] = use(""),
    [notice, say] = use(""),
    [query, search] = use(""),
    [cat, choose] = use(""),
    [area, locate] = stored("br-area", areas[0]),
    [filter, refine] = use(""),
    [sort, orderBy] = use("Nearby"),
    [bag, update] = stored("br-bag", {}),
    [fav, like] = stored("br-fav", []),
    [coupon, apply] = use(""),
    [busy, lock] = use(false);
  const key = useRef(null),
    revision = useRef(0),
    rail = useRef(),
    timer = useRef();
  function message(s) {
    clearTimeout(timer.current);
    say(s);
    timer.current = setTimeout(() => say(""), 5000);
  }
  async function refresh() {
    const n = ++revision.current;
    try {
      const d = await api("state");
      if (n === revision.current) {
        set(d);
        if (!d.user) {
          go((current) => (current === "orders" ? "home" : current));
          pop((current) => (current === "account" ? "" : current));
        }
      }
    } catch {
      message("Offline. Retrying shortly.");
    }
  }
  useAlerts(data, refresh, message);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, []);
  async function send(path, p, done) {
    if (busy) return;
    lock(true);
    try {
      const result = await api(path, p);
      await refresh();
      done?.(result);
    } catch (e) {
      message(e.message);
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    if (!android) return;
    window.biteBack = () => {
      const dialog = document.querySelector("dialog[open]");
      if (dialog) {
        dialog.querySelector(".close")?.click();
        return true;
      }
      if (panel) {
        pop("");
        return true;
      }
      if (screen !== "home") {
        go("home");
        window.scrollTo(0, 0);
        return true;
      }
      if (query || cat || filter) {
        search("");
        choose("");
        refine("");
        return true;
      }
      return false;
    };
    return () => {
      delete window.biteBack;
    };
  }, [panel, screen, query, cat, filter]);
  if (!data)
    return (
      <main>
        <Logo />
        <p>{notice || "Finding restaurants…"}</p>
        {android && !offlineDemo && <a href="/?offline">Open offline demo</a>}
      </main>
    );
  const { user, shops, menu, orders, reviews } = data,
    role = user?.role,
    isPartner = user && role !== "customer";
  const shop = (id) => shops.find((s) => s.id === id);
  const lines = Object.entries(bag)
    .map(([id, qty]) => ({ ...menu.find((m) => m.id === +id), qty }))
    .filter((x) => x.id);
  const subtotal = lines.reduce((s, l) => s + l.qty * l.price, 0),
    discount =
      coupon === "RUSH20" && subtotal >= 199
        ? Math.min(100, Math.floor(subtotal / 5))
        : 0,
    total = subtotal - discount + 35;
  function nav(page) {
    go(page);
    pop("");
    window.scrollTo(0, 0);
  }
  function repeat(o) {
    if (!shop(o.shop)?.opened)
      return message("Restaurant closed or unavailable.");
    const bagNext = {};
    for (const line of o.items) {
      const dish = menu.find(
        (m) => m.shop === o.shop && m.id === line.id && m.name === line.name,
      );
      if (!dish || dish.available === 0)
        return message(
          line.name + " is unavailable. Choose from the current menu.",
        );
      bagNext[dish.id] = line.qty;
    }
    if (lines.length && !confirm("Replace your current bag?")) return;
    key.current = null;
    apply("");
    update(bagNext);
    pop("bag");
    message("Review current prices before checkout.");
  }
  function adjust(item, delta) {
    let b = Object.fromEntries(lines.map((m) => [m.id, m.qty]));
    if (lines.length && lines[0].shop !== item.shop) {
      if (!confirm("Replace your bag with items from this restaurant?")) return;
      b = {};
    }
    b[item.id] = (b[item.id] || 0) + delta;
    if (b[item.id] <= 0) delete b[item.id];
    if (b[item.id] > 20) return message("Maximum 20 portions per item.");
    update(b);
    key.current = null;
  }
  function quantity(m) {
    return bag[m.id] ? (
      <div className="counter">
        <button aria-label="Remove one" onClick={() => adjust(m, -1)}>
          <Minus />
        </button>
        {bag[m.id]}
        <button aria-label="Add one" onClick={() => adjust(m, 1)}>
          <Plus />
        </button>
      </div>
    ) : (
      <button className="outline" onClick={() => adjust(m, 1)}>
        Add <Plus />
      </button>
    );
  }
  function auth(register) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(
            register ? "register" : "login",
            Object.fromEntries(new FormData(e.target)),
            () => {
              nav("home");
              message("Signed in");
            },
          );
        }}
      >
        <Logo />
        <h2>{register ? "Create a customer account" : "Sign in"}</h2>
        {register && (
          <label>
            Your name
            <input name="name" required />
          </label>
        )}
        <label>
          Email
          <input type="email" name="email" required />
        </label>
        <label>
          Password
          <input type="password" name="password" required minLength="8" />
        </label>
        <button className="primary" disabled={busy}>
          {register ? "Create account" : "Sign in"}
        </button>
        <button
          type="button"
          onClick={() => pop(register ? "login" : "register")}
        >
          {register ? "Back to sign in" : "New here? Create an account"}
        </button>
        {!register && data.features?.otp && (
          <>
            <button type="button" onClick={() => pop("otp")}>
              Sign in with email code
            </button>
            <button type="button" onClick={() => pop("reset")}>
              Forgot password?
            </button>
          </>
        )}
        {register && (
          <small>
            To become a partner, create a new account, then choose Become a
            partner in Account.
          </small>
        )}
      </form>
    );
  }
  const visible = shops
    .filter((s) => {
      const dishes = menu.filter((m) => m.shop === s.id && matches(m));
      if (((budget || veg) && !dishes.length) || (rated && s.stars < 4))
        return false;
      return (
        (!cat || s.category === cat) &&
        (!query ||
          [s.name, s.category, ...dishes.map((m) => m.name)]
            .join(" ")
            .toLowerCase()
            .includes(query.toLowerCase().trim())) &&
        (!filter ||
          (filter === "Veg only"
            ? menu.filter((m) => m.shop === s.id).every((m) => m.veg)
            : filter === "Under 25 min"
              ? s.eta < 25
              : filter === "Saved"
                ? fav.includes(s.id)
                : s.opened))
      );
    })
    .sort((a, b) =>
      sort === "Fastest"
        ? a.eta - b.eta
        : sort === "Top rated"
          ? b.stars - a.stars
          : Number(b.area === area) - Number(a.area === area),
    );
  function home() {
    return (
      <>
        {!query && (
          <>
            <section className="hero">
              <Photo id={2} />
              <div className="copy">
                <span className="eyebrow">BITE RUSH SPECIAL</span>
                <h1>
                  Big bites.
                  <br />
                  Bigger savings.
                </h1>
                <p>Get 20% off up to ₹100 on orders of ₹199 or more.</p>
                <button
                  onClick={() => {
                    apply("RUSH20");
                    document
                      .getElementById("list")
                      .scrollIntoView({ behavior: "smooth" });
                    message("RUSH20 saved for checkout");
                  }}
                >
                  {coupon ? "RUSH20 saved" : "Use RUSH20"} <ArrowRight />
                </button>
              </div>
            </section>
            <div className="row">
              <h2>What are you craving?</h2>
              <div className="actions">
                <button
                  aria-label="Previous categories"
                  onClick={() =>
                    rail.current.scrollBy({ left: -340, behavior: "smooth" })
                  }
                >
                  <ChevronLeft />
                </button>
                <button
                  aria-label="More categories"
                  onClick={() =>
                    rail.current.scrollBy({ left: 340, behavior: "smooth" })
                  }
                >
                  <ChevronRight />
                </button>
              </div>
            </div>
            <div className="rail" ref={rail}>
              {categories.map((name, i) => (
                <button
                  className={cat === name ? "chosen" : ""}
                  key={name}
                  onClick={() => choose(cat === name ? "" : name)}
                >
                  <Photo id={i} />
                  {name}
                </button>
              ))}
            </div>
          </>
        )}
        <section id="list">
          <div className="row">
            <h2>{query ? "Search results" : cat || "Restaurants near you"}</h2>
            <label className="sort">
              <SlidersHorizontal />
              <select
                aria-label="Sort"
                value={sort}
                onChange={(e) => orderBy(e.target.value)}
              >
                {["Nearby", "Fastest", "Top rated"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="advanced">
            <select
              aria-label="Dish budget"
              value={budget}
              onChange={(e) => limit(e.target.value)}
            >
              <option value="">Any price</option>
              {[100, 150, 250, 400].map((v) => (
                <option key={v} value={v}>
                  Up to ₹{v}
                </option>
              ))}
            </select>
            <button aria-pressed={rated} onClick={() => rateOnly(!rated)}>
              4★ & above
            </button>
            <button aria-pressed={veg} onClick={() => vegOnly(!veg)}>
              Veg dishes
            </button>
            {(budget || rated || veg || filter || cat) && (
              <button
                onClick={() => {
                  limit("");
                  rateOnly(false);
                  vegOnly(false);
                  refine("");
                  choose("");
                }}
              >
                Reset filters
              </button>
            )}
          </div>
          <div className="actions filters">
            {["", "Veg only", "Under 25 min", "Open now", "Saved"].map((f) => (
              <button
                key={f}
                className={filter === f ? "active" : ""}
                onClick={() => refine(f)}
              >
                {f || "All"}
              </button>
            ))}
          </div>
          <div className="grid">
            {visible.map((s) => (
              <article className="tile" key={s.id}>
                <button className="card" onClick={() => nav(s.id)}>
                  <Photo id={s.photo} />
                  <div className="row">
                    <h3>{s.name}</h3>
                    {s.stars ? (
                      <span className="rating">
                        <Star />
                        {s.stars}
                      </span>
                    ) : (
                      <small>New</small>
                    )}
                  </div>
                  <p>
                    {s.category} · {s.area}
                  </p>
                  <span className="eta">
                    <Clock />
                    {s.opened ? s.eta + " min" : "Closed"}
                  </span>
                </button>
                <button
                  className="heart"
                  aria-label={"Save " + s.name}
                  onClick={() =>
                    like(
                      fav.includes(s.id)
                        ? fav.filter((x) => x !== s.id)
                        : [...fav, s.id],
                    )
                  }
                >
                  <Heart fill={fav.includes(s.id) ? "#cd3816" : "white"} />
                </button>
              </article>
            ))}
          </div>
          {!visible.length && (
            <button
              onClick={() => {
                choose("");
                refine("");
                search("");
              }}
            >
              No matches. Clear filters
            </button>
          )}
        </section>
      </>
    );
  }

  function restaurant(s) {
    if (!s) return <p>Restaurant unavailable</p>;
    return (
      <>
        <button onClick={() => nav("home")}>
          <ChevronLeft /> All restaurants
        </button>
        <section className="shop">
          <Photo id={s.photo} />
          <div>
            <h1>{s.name}</h1>
            <p>
              {s.category} · {s.area} · {s.eta} min
            </p>
            <p>
              {s.stars
                ? s.stars + " ★ · " + s.ratings + " ratings"
                : "New restaurant"}
            </p>
          </div>
        </section>
        <h2>Menu</h2>
        {(budget || veg) && (
          <button
            onClick={() => {
              limit("");
              vegOnly(false);
            }}
          >
            Show full menu
          </button>
        )}
        {menu
          .filter((m) => m.shop === s.id && matches(m))
          .map((m) => (
            <div key={m.id} className="dish">
              <Photo id={m.photo} />
              <div>
                <small>{m.veg ? "🟢 Veg" : "🔴 Non-veg"}</small>
                <h3>{m.name}</h3>
                {rupees(m.price)}
              </div>
              {s.opened ? quantity(m) : "Closed"}
            </div>
          ))}
        {reviews
          .filter((r) => r.shop === s.id)
          .map((r, i) => (
            <p key={i}>
              {r.rating} ★ · {r.review}
            </p>
          ))}
      </>
    );
  }
  function cart() {
    return (
      <>
        <h2>Your bag</h2>
        {!lines.length ? (
          <p>Add something delicious to get started.</p>
        ) : (
          <>
            <h3>{shop(lines[0].shop)?.name}</h3>
            {lines.map((m) => (
              <div className="dish" key={m.id}>
                <div>
                  {m.name}
                  <p>{rupees(m.price * m.qty)}</p>
                </div>
                {quantity(m)}
              </div>
            ))}
            <button
              className="outline"
              onClick={() => apply(coupon ? "" : "RUSH20")}
            >
              {coupon ? "Remove RUSH20" : "Apply RUSH20 · 20% off"}
            </button>
            {coupon && !discount && <p>Minimum subtotal ₹199</p>}
            <p className="row">
              Delivery fee <strong>₹35</strong>
            </p>
            <p className="row">
              Offer <strong>−{rupees(discount)}</strong>
            </p>
            <h3 className="row">
              Total <span>{rupees(total)}</span>
            </h3>
            {user ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  send(
                    "order",
                    {
                      ...Object.fromEntries(new FormData(e.target)),
                      address:
                        new FormData(e.target).get("address") +
                        ", " +
                        area +
                        ", Bhubaneswar",
                      items: lines.map(({ id, qty }) => ({ id, qty })),
                      shop: lines[0].shop,
                      total,
                      coupon: discount ? coupon : "",
                      key: (key.current ??=
                        android || data.demo13
                          ? "v13-" + requestKey()
                          : requestKey()),
                    },
                    () => {
                      update({});
                      apply("");
                      key.current = null;
                      nav("orders");
                    },
                  );
                }}
              >
                {offlineDemo ? (
                  <p>
                    Demo delivery in {area}. No payment or delivery will take
                    place.
                  </p>
                ) : (
                  <>
                    {data.addresses?.length > 0 && (
                      <label>
                        Saved address
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            const a = data.addresses.find(
                              (x) => x.id === Number(e.target.value),
                            );
                            const f = e.target.form.elements;
                            f.address.value = a?.street || "";
                            f.phone.value = a?.phone || "";
                            if (a) locate(a.area);
                          }}
                        >
                          <option value="">Enter manually</option>
                          {data.addresses.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.label} · {a.area}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label>
                      Delivery address · {area}
                      <input
                        name="address"
                        placeholder="Flat, building and street"
                        required
                        maxLength="180"
                      />
                    </label>
                    <label>
                      Mobile number
                      <input
                        type="tel"
                        name="phone"
                        pattern="[0-9]{10}"
                        required
                      />
                    </label>
                    <label>
                      Payment
                      <select name="payment">
                        <option>Cash on delivery</option>
                        <option>Test payment</option>
                        {data.features?.payment && (
                          <option>Razorpay test</option>
                        )}
                      </select>
                    </label>
                    <small>
                      Test payments simulate success without charging you.
                    </small>
                  </>
                )}
                <button disabled={busy} className="primary">
                  {offlineDemo ? "Simulate order" : "Place order"} ·{" "}
                  {rupees(total)}
                </button>
              </form>
            ) : (
              <button className="primary" onClick={() => pop("login")}>
                Sign in to checkout
              </button>
            )}
          </>
        )}
      </>
    );
  }
  return (
    <>
      <header>
        {android && (
          <div className="mode">
            <strong>{offlineDemo ? "Offline demo" : "Online demo"}</strong>
            <a href={offlineDemo ? "/" : "/?offline"}>
              {offlineDemo ? "Go online" : "Offline demo"}
            </a>
          </div>
        )}
        <div className="bar">
          <button
            onClick={() => {
              nav("home");
              search("");
              choose("");
            }}
          >
            <Logo />
          </button>
          {!isPartner && (
            <>
              <label className="place">
                <MapPin />
                <select
                  aria-label="Delivery locality in Bhubaneswar"
                  value={area}
                  onChange={(e) => locate(e.target.value)}
                >
                  {areas.map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              </label>
              <label className="search">
                <Search />
                <input
                  aria-label="Search"
                  type="search"
                  value={query}
                  placeholder="Search restaurants or dishes"
                  onChange={(e) => {
                    search(e.target.value);
                    choose("");
                    refine("");
                    if (screen !== "home") nav("home");
                  }}
                />
              </label>
              {user && (
                <button onClick={() => nav("orders")}>
                  <PackageCheck />
                  Orders
                </button>
              )}
              <button className="bag" onClick={() => pop("bag")}>
                <ShoppingBag />
                Bag {lines.reduce((n, m) => n + m.qty, 0)}
              </button>
            </>
          )}
          {!offlineDemo && (
            <button onClick={() => pop(user ? "account" : "login")}>
              <UserRound />
              {user ? user.name : "Sign in"}
            </button>
          )}
        </div>
      </header>
      <main>
        {isPartner ? (
          <Partner key={user.id} {...{ data, send, busy, message, notice }} />
        ) : screen === "home" ? (
          home()
        ) : screen === "orders" && user ? (
          <>
            <h2>My orders</h2>
            {offlineDemo && (
              <p>
                Simulated delivery takes one minute. Orders stay on this phone.
              </p>
            )}
            <Orders repeat={repeat} {...{ data, send, busy, message }} />
          </>
        ) : (
          restaurant(shop(screen))
        )}
      </main>
      <footer>
        <button onClick={() => toggle(!dark)}>
          {dark ? "Light mode" : "Dark mode"}
        </button>
        <Logo />
        <p>Bhubaneswar · Demo · Fictional restaurants</p>
        {offlineDemo ? (
          <a href="/">Go online for customer and staff login</a>
        ) : (
          <button onClick={() => pop(user ? "account" : "login")}>
            {user ? "Account" : "Restaurant, delivery & admin login"}
          </button>
        )}
      </footer>
      {panel && (
        <Modal close={() => pop("")}>
          {panel === "bag" ? (
            cart()
          ) : panel === "addresses" && user ? (
            <Addresses
              {...{ data, send, areas, area, busy }}
              back={() => pop("account")}
            />
          ) : panel === "apply" && user ? (
            <Apply
              {...{ data, areas, categories, send, busy }}
              back={() => pop("account")}
            />
          ) : panel === "otp" || panel === "reset" ? (
            <CodeLogin
              purpose={panel === "otp" ? "login" : "reset"}
              {...{ send, busy, nav, pop }}
            />
          ) : panel === "account" ? (
            <>
              <h2>{user?.name}</h2>
              <p>
                {user?.email} · {role}
              </p>
              <div className="account-links">
                {role === "customer" && (
                  <>
                    <button onClick={() => pop("addresses")}>
                      Saved addresses
                    </button>
                    <button onClick={() => pop("apply")}>
                      Become a partner
                    </button>
                  </>
                )}
                {window.BiteAlerts && (
                  <button onClick={() => window.BiteAlerts.toggle()}>
                    Toggle order notifications
                  </button>
                )}
              </div>
              <button
                onClick={() =>
                  send("logout", {}, () => {
                    update({});
                    nav("home");
                  })
                }
              >
                <LogOut /> Sign out
              </button>
            </>
          ) : (
            auth(panel === "register")
          )}
          {notice && <p role="alert">{notice}</p>}
        </Modal>
      )}
      {notice && !panel && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </>
  );
}
function Location({ o, message }) {
  const [live, share] = use(false);
  useEffect(() => {
    if (!live) return;
    if (!navigator.geolocation) {
      share(false);
      message("GPS unavailable");
      return;
    }
    const watch = navigator.geolocation.watchPosition(
      (pos) =>
        api("position", {
          id: o.id,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        }).catch((e) => {
          message(e.message);
          share(false);
        }),
      () => {
        share(false);
        message("Location unavailable. Check permission.");
      },
      { enableHighAccuracy: true },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [live, o.id]);
  return (
    <button onClick={() => share(!live)}>
      <Navigation />
      {live ? "Stop sharing GPS" : "Share GPS with customer"}
    </button>
  );
}
function Orders({ repeat, data, send, busy, message }) {
  if (!data.user) return null;
  const role = data.user.role;
  return (
    <div className="orders">
      {!data.orders.length && <p>No orders here yet.</p>}
      {data.orders.map((o) => {
        const actions = {
          customer: { Placed: [["Cancel", "Cancelled"]] },
          restaurant: {
            Placed: [
              ["Accept order", "Preparing"],
              ["Decline", "Declined"],
            ],
            Preparing: [["Ready for pickup", "Ready"]],
          },
          rider: {
            Ready: [["Claim delivery", "Assigned"]],
            Assigned: [["Picked up", "Picked up"]],
            "Picked up": [["Mark delivered", "Delivered"]],
          },
        };
        return (
          <section id={"order-" + o.id} className="panel" key={o.id}>
            <div className="row">
              <h3>
                #{o.id} · {o.restaurant}
              </h3>
              <b className="status">{o.status}</b>
            </div>
            <p>{new Date(o.created * 1000).toLocaleString("en-IN")}</p>
            {o.items.map((item, i) => (
              <div className="row" key={i}>
                {item.qty} × {item.name}
                <strong>{rupees(item.price * item.qty)}</strong>
              </div>
            ))}
            <p>
              {o.address || "Pickup · " + o.area} {o.phone && " · " + o.phone}
            </p>
            <b>
              {o.payment} · {rupees(o.subtotal - o.discount + o.fee)}
            </b>
            {["Cancelled", "Declined"].includes(o.status) && (
              <p>
                {["Test payment", "Razorpay test · paid"].includes(o.payment)
                  ? "Simulated refund · " +
                    rupees(o.subtotal - o.discount + o.fee) +
                    " · no funds moved"
                  : "Closed · no payment due"}
              </p>
            )}
            {o.status === "Delivered" && role !== "customer" && (
              <details className="thread">
                <summary>Demo payout breakdown</summary>
                {role !== "rider" && (
                  <p>Restaurant · {rupees(o.subtotal - cash(o))}</p>
                )}
                {role !== "restaurant" && <p>Rider · {rupees(o.fee)}</p>}
                {role === "admin" && (
                  <p>
                    Platform after discount · {rupees(cash(o) - o.discount)}
                  </p>
                )}
                <small>Simulated amounts. No bank transfer.</small>
              </details>
            )}
            <p>{o.events.map((e) => e.status).join(" → ")}</p>
            {repeat && terminal.includes(o.status) && (
              <button
                className="outline"
                disabled={busy}
                onClick={() => repeat(o)}
              >
                Order again
              </button>
            )}
            {o.messages && <Thread {...{ o, role, send, busy }} />}
            {o.driver && <p>Rider · {o.driver}</p>}
            {o.lat != null && (
              <Tracking
                key={o.id}
                o={o}
                api={api}
                enabled={data.features?.maps}
              />
            )}
            {role === "customer" && o.status === "Awaiting payment" && (
              <Pay {...{ o, send, busy }} />
            )}
            {role === "rider" && o.address && !terminal.includes(o.status) && (
              <a
                href={
                  "https://www.google.com/maps/dir/?api=1&destination=" +
                  encodeURIComponent(o.address)
                }
                target="_blank"
                rel="noreferrer"
              >
                Navigate to customer ↗
              </a>
            )}
            {role === "rider" && o.status === "Picked up" && (
              <Location {...{ o, message }} />
            )}
            <div className="buttons">
              {actions[role]?.[o.status]?.map(([label, next], i) => (
                <button
                  key={next}
                  disabled={busy}
                  className={i ? "outline" : "primary"}
                  onClick={() => {
                    if (
                      !["Cancelled", "Declined", "Delivered"].includes(next) ||
                      confirm(
                        next === "Cancelled"
                          ? "Cancel order #" +
                              o.id +
                              "? This cannot be undone. Any prepaid amount is simulated."
                          : label + "?",
                      )
                    ) {
                      const code =
                        next === "Delivered" && o.needsCode
                          ? prompt(
                              "Enter the customer's six-digit delivery code",
                            )
                          : undefined;
                      if (code !== null)
                        send("status", {
                          id: o.id,
                          next,
                          code,
                          handoff: next === "Picked up",
                        });
                    }
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            {role === "customer" && o.status === "Delivered" && !o.rating && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  send("rate", {
                    id: o.id,
                    rating: +e.target.rating.value,
                    review: e.target.review.value,
                  });
                }}
              >
                <label>
                  Rating
                  <select name="rating">
                    {[5, 4, 3, 2, 1].map((x) => (
                      <option key={x} value={x}>
                        {x} stars
                      </option>
                    ))}
                  </select>
                </label>
                <input
                  aria-label="Review"
                  name="review"
                  required
                  placeholder="How was your food?"
                />
                <button className="primary">Post review</button>
              </form>
            )}
            {o.rating && (
              <p>
                {o.rating} ★ · {o.review}
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Partner({ data, send, busy, message, notice }) {
  const { user, shops, menu, orders, accounts, commission } = data,
    role = user.role;
  const [tab, show] = use("Orders"),
    [edit, change] = use(null);
  const mine = shops.find((s) => s.id === user.shop);
  const delivered = orders.filter((o) => o.status === "Delivered");
  const earnings = delivered.reduce(
    (n, o) =>
      n +
      (role === "rider"
        ? o.fee
        : role === "admin"
          ? cash(o) - o.discount
          : o.subtotal - cash(o)),
    0,
  );
  return (
    <>
      <small>{role.toUpperCase()} WORKSPACE</small>
      <div className="row">
        <h2>{mine?.name || user.name}</h2>
        {mine && (
          <button className="outline" onClick={() => send("open", {})}>
            {mine.opened ? "Pause orders" : "Open restaurant"}
          </button>
        )}
      </div>
      {role === "admin" && tab === "Orders" && <Operations orders={orders} />}
      {role === "rider" && data.dispatch !== undefined && (
        <button
          disabled={busy}
          className="outline"
          onClick={() => send("dispatch", { enabled: !data.dispatch })}
        >
          {data.dispatch
            ? "Pause auto-assignment"
            : "Auto-accept next delivery (15 min)"}
        </button>
      )}
      <div className="stats">
        {[
          ["Active", orders.filter((o) => !terminal.includes(o.status)).length],
          ["Delivered", delivered.length],
          [role === "admin" ? "Net commission" : "Earnings", rupees(earnings)],
        ].map(([k, v]) => (
          <section key={k}>
            <small>{k}</small>
            <h2>{v}</h2>
          </section>
        ))}
      </div>
      <div className="buttons filters">
        {[
          "Orders",
          ...(mine
            ? ["Menu"]
            : role === "admin"
              ? ["Analytics", "Applications", "Restaurants", "Users"]
              : []),
        ].map((x) => (
          <button
            key={x}
            className={tab === x ? "active" : ""}
            onClick={() => show(x)}
          >
            {x}
          </button>
        ))}
      </div>
      {tab === "Orders" && <Orders {...{ data, send, busy, message }} />}
      {tab === "Analytics" && role === "admin" && <Analytics orders={orders} />}
      {tab === "Applications" && role === "admin" && (
        <Applications {...{ data, send, busy }} />
      )}
      {tab === "Restaurants" && (
        <>
          <form
            className="panel"
            onSubmit={(e) => {
              e.preventDefault();
              send("commission", { value: +e.target.valueInput.value }, () =>
                message("Commission updated"),
              );
            }}
          >
            <label>
              Commission for new orders (%)
              <input
                type="number"
                name="valueInput"
                min="0"
                max="50"
                defaultValue={commission}
                required
              />
            </label>
            <button className="primary">Update commission</button>
          </form>
          {shops.map((s) => (
            <div key={s.id} className="dish">
              <Photo id={s.photo} />
              <strong>
                {s.name} · {s.area}
              </strong>
              <button
                className="outline"
                onClick={() => send("approve", { id: s.id })}
              >
                {s.approved ? "Suspend" : "Approve"}
              </button>
            </div>
          ))}
        </>
      )}
      {tab === "Users" &&
        accounts.map((u) => (
          <div className="dish" key={u.id}>
            <div>
              {u.name} · {u.role}
              <p>{u.email}</p>
            </div>
            {u.id !== user.id && (
              <button
                className="outline"
                onClick={() => send("user", { id: u.id })}
              >
                {u.active ? "Disable" : "Enable"}
              </button>
            )}
          </div>
        ))}
      {tab === "Menu" && (
        <>
          <button className="primary" onClick={() => change({})}>
            Add dish
          </button>
          {menu
            .filter((m) => m.shop === mine.id)
            .map((m) => (
              <div key={m.id} className="dish">
                <Photo id={m.photo} />
                <div>
                  <b>{m.name}</b>
                  <p>{rupees(m.price)}</p>
                </div>
                <div className="buttons">
                  <button onClick={() => change(m)}>Edit</button>
                  <button
                    className="outline"
                    onClick={() => send("toggle", { id: m.id })}
                  >
                    {m.available ? "Hide" : "Show"}
                  </button>
                </div>
              </div>
            ))}
        </>
      )}
      {edit && (
        <Modal close={() => change(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = e.target.elements;
              send(
                "item",
                {
                  id: edit.id,
                  name: f.dish.value,
                  price: +f.price.value,
                  photo: +f.photo.value,
                  veg: f.veg.checked,
                },
                () => change(null),
              );
            }}
          >
            <h2>Menu item</h2>
            <label>
              Dish name
              <input name="dish" required defaultValue={edit.name} />
            </label>
            <label>
              Price ₹
              <input
                name="price"
                type="number"
                min="1"
                max="5000"
                required
                defaultValue={edit.price}
              />
            </label>
            <label>
              Photo
              <select name="photo" defaultValue={edit.photo ?? mine.photo}>
                {categories.map((s, i) => (
                  <option key={s} value={i}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <input type="checkbox" name="veg" defaultChecked={!!edit.veg} />{" "}
              Vegetarian
            </label>
            <button className="primary">Save dish</button>
            {notice ? (
              <p role="alert">{notice}</p>
            ) : (
              <small>Changes appear on the menu immediately.</small>
            )}
          </form>
        </Modal>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
