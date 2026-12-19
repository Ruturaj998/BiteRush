const headers = {
  "Access-Control-Allow-Origin": "https://appassets.androidplatform.net",
  "Access-Control-Allow-Headers": "content-type,x-bite-session",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Cache-Control": "no-store",
};
const respond = (data: unknown, status = 200) =>
  Response.json(data, { headers, status });
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (
    req.method !== "POST" ||
    Number(req.headers.get("content-length")) > 16384
  )
    return respond({ error: "Invalid request" }, 400);
  try {
    const body = await req.text();
    if (body.length > 16384)
      return respond({ error: "Request too large" }, 413);
    let parsed;
    try {
      parsed = JSON.parse(body);
    } catch {
      return respond({ error: "Invalid JSON." }, 400);
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return respond({ error: "Invalid input." }, 400);
    const { action, p = {} } = parsed;
    if (
      typeof action !== "string" ||
      !p ||
      Array.isArray(p) ||
      typeof p !== "object"
    )
      return respond({ error: "Invalid input" }, 400);
    const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const peer =
      req.headers.get("cf-connecting-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0] ||
      "anonymous";
    const peer_hash = Array.from(
      new Uint8Array(
        await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(secret + peer),
        ),
      ),
      (x) => x.toString(16).padStart(2, "0"),
    ).join("");
    if (action.startsWith("_"))
      return respond({ error: "Invalid operation" }, 403);
    const env = (key: string) => Deno.env.get(key) || "";
    const razor = env("RAZORPAY_KEY_ID"),
      key = env("RAZORPAY_KEY_SECRET");
    const features = {
      payment: razor.startsWith("rzp_test_") && !!key,
      otp: !!(env("RESEND_API_KEY") && env("OTP_FROM")),
      maps: !!env("GOOGLE_MAPS_STATIC_KEY"),
    };
    async function rpc(op: string, data: Record<string, unknown>) {
      const r = await fetch(env("SUPABASE_URL") + "/rest/v1/rpc/bite_mobile", {
        method: "POST",
        headers: {
          apikey: secret,
          Authorization: "Bearer " + secret,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: op,
          p: data,
          session_key: req.headers.get("x-bite-session") || "",
          peer_hash,
        }),
      });
      const out = await r.json();
      if (!r.ok) {
        console.error("RPC error", out.code);
        return { error: "Check your input and retry." };
      }
      return out;
    }
    if (action === "request_code" || action === "verify_code") {
      if (!features.otp)
        return respond({ error: "Email delivery isn't configured." }, 503);
      const email = String(p.email || "")
        .trim()
        .toLowerCase();
      if (
        !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
        !["reset", "login"].includes(p.purpose)
      )
        return respond({ error: "Invalid email or purpose." }, 400);
      const issue = action === "request_code";
      const code = issue
        ? String(
            crypto.getRandomValues(new Uint32Array(1))[0] % 1000000,
          ).padStart(6, "0")
        : String(p.code);
      const digest = Array.from(
        new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(
              JSON.stringify([secret, email, p.purpose, code]),
            ),
          ),
        ),
        (x) => x.toString(16).padStart(2, "0"),
      ).join("");
      const result = await rpc(issue ? "_issue" : "verify_code", {
        email,
        purpose: p.purpose,
        digest,
        password: p.password,
      });
      if (
        result.error?.startsWith("Try again") ||
        result.error?.startsWith("Too many")
      )
        return respond(result, 429);
      if (!issue) return respond(result, result.error ? 400 : 200);
      if (result.send) {
        const delivery = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + env("RESEND_API_KEY"),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: env("OTP_FROM"),
            to: [email],
            subject: "Your BiteRush code",
            text:
              "Your BiteRush " +
              p.purpose +
              " code is " +
              code +
              ". Expires in 10 minutes. Do not share this code.",
          }),
        });
        if (!delivery.ok) {
          await rpc("_discard", { email, purpose: p.purpose, digest });
          console.error("Email provider error", delivery.status);
        }
      }
      return respond({ ok: true });
    }
    if (action === "map") {
      if (!features.maps) return respond({ error: "Maps unavailable" }, 503);
      const location = await rpc("_map", { id: p.id });
      if (location.error) return respond(location, 403);
      const params = new URLSearchParams({
        size: "520x240",
        zoom: "15",
        markers: location.lat + "," + location.lng,
        key: env("GOOGLE_MAPS_STATIC_KEY"),
      });
      const map = await fetch(
        "https://maps.googleapis.com/maps/api/staticmap?" + params,
      );
      if (!map.ok || !map.headers.get("content-type")?.startsWith("image/"))
        return respond({ error: "Map unavailable" }, 503);
      const bytes = new Uint8Array(await map.arrayBuffer());
      let raw = "";
      for (let i = 0; i < bytes.length; i += 8192)
        raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return respond({ image: "data:image/png;base64," + btoa(raw) });
    }
    if (
      (action === "order" && p.payment === "Razorpay test") ||
      ["pay", "verify_payment", "cancel_payment"].includes(action)
    ) {
      if (!features.payment)
        return respond({ error: "Razorpay is not configured." }, 503);
      if (action !== "order") {
        const info = await rpc("_payment", { id: p.id, intent: action });
        if (info.error) return respond(info, 400);
        const ref = "bite-" + Number(p.id);
        const provider = async (path: string, body?: object) => {
          const r = await fetch(
            "https://api.razorpay.com/v1/payment_links" + path,
            {
              method: body ? "POST" : "GET",
              headers: {
                Authorization: "Basic " + btoa(razor + ":" + key),
                "Content-Type": "application/json",
              },
              body: body ? JSON.stringify(body) : undefined,
            },
          );
          if (!r.ok) throw new Error("Razorpay unavailable");
          return r.json();
        };
        if (action === "cancel_payment" && !info.started) {
          const cancelled = await rpc("_cancel_payment", { id: p.id });
          return respond(cancelled, cancelled.error ? 409 : 200);
        }
        if (!info.started)
          return respond({ error: "Open payment first." }, 400);
        let link;
        if (info.provider_id)
          link = await provider("/" + encodeURIComponent(info.provider_id));
        else {
          const existing = await provider(
            "?reference_id=" + encodeURIComponent(ref),
          );
          if (!Array.isArray(existing.payment_links))
            return respond({ error: "Could not check existing links." }, 502);
          link = existing.payment_links.find(
            (entry: { reference_id: string }) => entry.reference_id === ref,
          );
          if (!link && action === "pay")
            link = await provider("", {
              amount: info.amount,
              currency: "INR",
              reference_id: ref,
              description: "BiteRush test order " + Number(p.id),
            });
        }
        if (
          !link ||
          !link.id ||
          link.reference_id !== ref ||
          link.amount !== info.amount ||
          link.currency !== "INR" ||
          (info.provider_id && info.provider_id !== link.id)
        )
          return respond(
            { error: "Retry Get payment link to reconcile checkout." },
            409,
          );
        if (!/^https:\/\/rzp\.io\//.test(link.short_url))
          return respond({ error: "Invalid payment URL." }, 400);
        if (!info.provider_id) {
          const saved = await rpc("_link", {
            id: p.id,
            provider_id: link.id,
            url: link.short_url,
          });
          if (saved.error) return respond(saved, 409);
        }
        if (link.status === "paid" && link.amount_paid === info.amount) {
          const verified = await rpc("_paid", {
            id: p.id,
            provider_id: link.id,
          });
          return respond(verified, verified.error ? 409 : 200);
        }
        if (action === "cancel_payment") {
          if (link.status === "created")
            link = await provider(
              "/" + encodeURIComponent(link.id) + "/cancel",
              {},
            );
          if (
            !["cancelled", "expired"].includes(link.status) ||
            link.amount_paid !== 0 ||
            link.reference_id !== ref
          )
            return respond(
              { error: "Check your payment before cancelling." },
              409,
            );
          const result = await rpc("_cancel_payment", {
            id: p.id,
            provider_id: link.id,
          });
          return respond(result, result.error ? 409 : 200);
        }
        if (action === "pay" && link.status === "created")
          return respond({ url: link.short_url });
        return respond({ error: "Payment has not cleared." }, 400);
      }
    }
    const out = await rpc(action, p);
    if (action === "state" && !out.error) out.features = features;
    return respond(out, out.error ? 400 : 200);
  } catch {
    return respond({ error: "Unable to connect. Try again." }, 503);
  }
});
