# BiteRush 1.3 local test

For the bundled demo ZIP, extract everything and run Start-Demo.cmd on Windows or node demo/server.mjs on macOS or Linux. Node 24 is required. No npm install is needed for the bundled demo.

Use Node 24. From the project root run `npm ci` and `npm run demo`. After the database loads, open http://127.0.0.1:5197 on the same computer. Keep the terminal running. Only use fictional data.

The top links open separate roles in new tabs. The local server deliberately grants the selected test role to anyone on this computer. Keep it on loopback. Never publish it or connect it to production. All orders and messages disappear on restart. Refreshes run every five seconds. Sessions expire after eight hours.

1. In Customer, order from Dum & Spice. Select Test payment. Use a fictional ten-digit phone number.
2. Open Rider and opt into auto-assignment for the next 15 minutes. A matching rider must be idle and have a valid session.
3. In Dum & Spice, accept the order and mark it ready. Without an eligible volunteer, riders can still claim it manually.
4. In Rider, use delivery chat and mark the order picked up. In Customer, open Orders and read the six-digit code. Only share it at handoff. Five wrong attempts pause verification for five minutes.
5. In Rider, enter the code to finish. Check Admin for the simulated payout split. Use Customer to reorder at current prices. Cancel before acceptance to see the simulated refund. Send an order support message and reply as Admin.

The separate Rust/SQLite server and Android offline catalogue do not implement the new multi-user features. The local test uses the Supabase SQL migrations in memory with a stub for Realtime. No external OTP, payment, push or static-map provider is enabled by this server. Maps links open an external service. Do not send private addresses.

## Checks

- Run `node tests/delivery.mjs` for the isolated database checks.
- Run `npm run build` and `node tests/upgrade.mjs` for the mobile layout smoke test. Set CHROME to a Chromium executable if necessary.
- With the local demo running, run `node tests/demo-flow.mjs` to create and complete a fictional order.

## Android staging

The manifest uses version code 4. The compatible signing key is external. Test on a separate staging project and coordinate the mobile rollout before applying the delivery migration. Orders from older clients or pickups by older riders keep the legacy completion flow. Keep the previous database snapshot and app build together for rollback. The migration adds chat and support storage with no scheduled deletion. Set a retention period and review access before any use outside the demo.
