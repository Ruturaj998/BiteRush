import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim();
const url = "http://127.0.0.1:5194/api/state";
async function ready() {
  for (let n = 0; n < 60; n++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (response.ok) return response.json();
    } catch {}
    await delay(500);
  }
  throw Error("Test API did not start on port 5194");
}
docker("compose", "run", "--rm", "app", "cargo", "build", "--locked");
const id = docker(
  "compose",
  "run",
  "-d",
  "-e",
  "DB_PATH=/tmp/test.sqlite",
  "-e",
  "ACCESS_FILE=.local-test.txt",
  "-p",
  "127.0.0.1:5194:5184",
  "app",
  "target/debug/biterush",
);
assert.match(id, /^[a-f0-9]{64}$/);
try {
  const initial = await ready();
  assert.equal(initial.shops.length, 9);
  assert.equal(initial.orders.length, 0);
  const credentials = readFileSync(".local-test.txt", "utf8");
  docker("restart", "-t", "2", id);
  const after = await ready();
  assert.deepEqual(after.menu, initial.menu);
  assert.equal(readFileSync(".local-test.txt", "utf8"), credentials);
  console.log(
    "SQLite restart verified. Testing logins on the existing database.",
  );
  execFileSync(process.execPath, ["--test", "tests/flow.mjs"], {
    stdio: "inherit",
  });
} finally {
  docker("rm", "-f", id);
}
