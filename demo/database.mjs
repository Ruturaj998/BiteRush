import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import fs from "node:fs";
export async function database() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(
    `create role anon; create role authenticated; create role service_role bypassrls; create schema extensions; create extension pgcrypto schema extensions; create schema realtime; create function realtime.send(jsonb,text,text,boolean) returns void language sql as 'select null::void';`,
  );
  for (const file of fs.readdirSync("supabase/migrations").sort()) {
    console.log(file);
    await db.exec(
      "begin;" +
        fs.readFileSync("supabase/migrations/" + file, "utf8") +
        "\ncommit;",
    );
  }
  return db;
}
