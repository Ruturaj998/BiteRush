import { database } from "../demo/database.mjs";
import assert from "node:assert/strict";
try {
  const db = await database();
  await db.exec(`insert into bite.users(id,name,hash,role,shop) values (101,'A','x','customer',null),(102,'B','x','restaurant',1),(103,'C','x','rider',null),(104,'D','x','admin',null);
insert into bite.sessions select encode(extensions.digest(name,'sha256'),'hex'),id,2000000000 from bite.users;
insert into bite.orders(id,customer,shop,status,request_id) values(99,101,1,'Preparing','v13-abc');`);
  await db.exec(
    "grant usage on schema extensions,realtime to service_role; set role service_role;",
  );
  async function api(who, op, p = {}, fail = false) {
    const v = (
      await db.query("select public.bite_mobile($1,$2,$3,'test') as r", [
        op,
        JSON.stringify(p),
        who,
      ])
    ).rows[0].r;
    assert.equal(!!v.error, fail, op + ": " + v.error);
    return v;
  }
  const order = async (w) => (await api(w, "state")).orders[0];
  await api("C", "dispatch", { enabled: true });
  await api("B", "status", { id: 99, next: "Ready" });
  assert.equal((await order("A")).status, "Assigned");
  await api("A", "note", { id: 99, kind: "chat", body: "hello" });
  await api("A", "note", { id: 99, kind: "support", body: "help" });
  assert.equal((await order("C")).messages.length, 1);
  assert.equal((await order("D")).messages[0].kind, "support");
  await api("B", "note", { id: 99, kind: "chat", body: "hello" }, true);
  await api("C", "status", { id: 99, next: "Picked up", handoff: true });
  const code = (await order("A")).handoff;
  assert.match(code, /^\d{6}$/);
  assert.equal((await order("C")).handoff, null);
  await api("C", "status", { id: 99, next: "Delivered" }, true);
  await api("C", "status", { id: 99, next: "Delivered", code });
  assert.equal((await order("A")).status, "Delivered");
  await db.exec(
    "insert into bite.orders(id,customer,shop,status,rider,request_id) values(100,101,1,'Assigned',103,'legacy'),(101,101,1,'Assigned',103,'v13-new')",
  );
  for (const id of [100, 101]) {
    await api("C", "status", { id, next: "Picked up", handoff: id === 100 });
    await api("C", "status", { id, next: "Delivered" });
  }
  console.log("PASS");
  await db.close();
} catch (e) {
  console.error(e.message, e.where, e.stack.slice(0, 350));
  process.exit(1);
}
