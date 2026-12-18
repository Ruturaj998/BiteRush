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
    const { action, p = {} } = JSON.parse(body);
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
    const r = await fetch(
      Deno.env.get("SUPABASE_URL") + "/rest/v1/rpc/bite_api",
      {
        method: "POST",
        headers: {
          apikey: secret,
          Authorization: "Bearer " + secret,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action,
          p,
          session_key: req.headers.get("x-bite-session") || "",
          peer_hash,
        }),
      },
    );
    const out = await r.json();
    if (!r.ok) {
      console.error("RPC error", out.code);
      return respond(
        { error: "Unable to process request. Check your input." },
        400,
      );
    }
    return respond(out, out.error ? 400 : 200);
  } catch {
    return respond({ error: "Unable to connect. Try again." }, 503);
  }
});
