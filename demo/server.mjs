import { database } from "./database.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
const db = await database();
await db.exec(`
insert into bite.users(name,hash,role) values ('Customer','demo','customer'),('Rider','demo','rider'),('Admin','demo','admin');
insert into bite.users(name,hash,role,shop) select 'Shop '||id,'demo','restaurant',id from bite.shops where approved=1;
insert into bite.sessions select encode(extensions.digest(name,'sha256'),'hex'),id,extract(epoch from now())::integer+28800 from bite.users;
grant usage on schema extensions,realtime to service_role;
set role service_role;`);
const shops = (
  await db.query("select id,name from bite.shops where approved=1 order by id")
).rows;
const tabs = new Map([
  ["Customer", "Customer"],
  ["Rider", "Rider"],
  ["Admin", "Admin"],
  ...shops.map((s) => ["Shop " + s.id, s.name]),
]);
const host = "127.0.0.1:5197";
const mime = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".html": "text/html",
  ".png": "image/png",
  ".woff2": "font/woff2",
};
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Frame-Options", "DENY");
  if (
    req.headers.host !== host ||
    (req.headers.origin && req.headers.origin !== "http://" + host)
  ) {
    res.writeHead(403);
    return res.end();
  }
  const url = new URL(req.url, "http://" + host);
  try {
    if (url.pathname.startsWith("/api/")) {
      const role = decodeURIComponent(req.headers["x-demo-role"] || "");
      const action = url.pathname.slice(5);
      if (
        !tabs.has(role) ||
        !/^[a-z][a-z_]*$/.test(action) ||
        (action !== "state" &&
          (req.method !== "POST" || req.headers["x-biterush"] !== "web"))
      )
        throw Error();
      res.setHeader("Content-Type", "application/json");
      if (["login", "logout", "register"].includes(action)) {
        res.writeHead(400);
        return res.end(
          JSON.stringify({ error: "Use the demo role links at the top." }),
        );
      }
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 16384) throw Error();
      }
      const data = (
        await db.query("select public.bite_mobile($1,$2,$3,'local') as r", [
          action,
          body || "{}",
          role,
        ])
      ).rows[0].r;
      delete data.channel;
      if (action === "state") data.demo13 = true;
      if (data.error) res.writeHead(400);
      return res.end(JSON.stringify(data));
    }
    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    if (!/^(index.html|food.png|assets\/[\w.-]+)$/.test(file)) throw Error();
    let content = await readFile("dist/" + file);
    if (file === "index.html") {
      const role = url.searchParams.get("as") || "Customer";
      if (!tabs.has(role)) throw Error();
      const links = Array.from(
        tabs,
        ([key, label]) =>
          '<a target="_blank" rel="noopener" style="color:#ffbe92" href="/?as=' +
          encodeURIComponent(key) +
          '">' +
          label.replaceAll("&", "&amp;") +
          "</a>",
      ).join(" · ");
      content = content.toString().replace(
        "<body>",
        `<body><aside style="padding:12px;background:#281b16;color:white">Local test · ${role} · Fictional data only<br>${links}</aside>
 <script>const nativeFetch=window.fetch.bind(window);window.fetch=(url,options={})=>typeof url==='string'&&url.startsWith('/api/')?nativeFetch(url,{...options,headers:{...options.headers,'X-Demo-Role':'${encodeURIComponent(role)}'}}):nativeFetch(url,options)</script>`,
      );
    }
    res.setHeader(
      "Content-Type",
      mime[extname(file)] || "application/octet-stream",
    );
    res.end(content);
  } catch {
    res.writeHead(400);
    res.end("Invalid demo request");
  }
}).listen(5197, "127.0.0.1", () => console.log("Local demo http://" + host));
