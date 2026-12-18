# BiteRush

Local multi-restaurant delivery demo for Bhubaneswar. React and Vite build the storefront. A Rust Axum service serves the production bundle and JSON API on one origin. SQLite stores the fictional catalogue, accounts, sessions, orders, ratings and status history. [Editable Figma flows](https://www.figma.com/design/pZp9SQsNKn1RvqkbKTsa7x/BiteRush).

## Start on Windows

Install Node.js 22.12+ and start Docker Desktop in Linux container mode. From this folder in PowerShell run

```powershell
npm.cmd ci
npm.cmd run build
docker compose up -d
docker compose logs -f app
```

Wait for Cargo to finish compiling. Ctrl+C exits the log viewer. Open [BiteRush](http://127.0.0.1:5184) and choose Sign in. Get the generated local password with

```powershell
Get-Content .local-access.txt
```

| Account | Try this |
| --- | --- |
| customer@bite.test | Choose Dum & Spice, add biryani, apply RUSH20 and check out with fictional contact details. |
| shop1@bite.test | Accept the order, then mark it ready. Manage dishes under Menu. |
| rider@bite.test | Claim the ready order, pick it up and mark delivered. Location sharing is optional. |
| admin@bite.test | Check orders, adjust commission, review users or approve Bowl Stories. |

Use separate browser profiles for concurrent roles. Restaurant accounts range from shop1@bite.test through shop10@bite.test. Customers can register separately. The app refreshes every five seconds. The rider can share browser GPS during pickup-to-delivery tracking. Delivery clears the last position. Map links open externally.

The demo charges a flat ₹35 delivery fee. RUSH20 discounts food subtotals of at least ₹199 by 20%, rounded down to whole rupees and capped at ₹100. The platform funds discounts. The initial commission is 10% of the food subtotal. Payments and payouts are simulated, including cash collection. Nearby sorting uses the chosen locality, with sample delivery estimates.

## Development

Startup applies schema.sql and seeds an empty database with seed.sql and demo accounts. DB_PATH defaults to biterush.sqlite and ACCESS_FILE to .local-access.txt. These are process environment variables inside the container. Keep both files together and private. The password file is created only when seeding. Use npm.cmd run build after frontend changes and docker compose restart app after Rust changes. Run docker compose down to stop. Data persists in the project folder.

## Regression tests

Install Google Chrome, start Docker Desktop, run npm.cmd ci and make sure port 5194 is free. Run this from the project folder.

```powershell
npm.cmd test
```

The runner builds both components and starts an isolated Docker container mapping 127.0.0.1:5194 to 5184. It sets DB_PATH=/tmp/test.sqlite and ACCESS_FILE=.local-test.txt, restarts the container to check persistence, then tests login, access restrictions, registration, throttling, checkout, concurrent claims, location cleanup and reviews. Chrome checks mobile and desktop layouts, signed-out recovery and checkout without crypto.randomUUID. The runner removes the test container on exit. Local screenshots and demo credentials are ignored by Git.

The supported HTTP preview is loopback only. Use HTTPS for remote devices and browser GPS. Checkout keys use crypto.getRandomValues. Login and registration share a rolling limit of 20 requests per minute per peer IP and four concurrent password workers per server process.

## Local demo only

Do not expose the seeded app publicly. The demo accounts share a generated password. Before hosting, remove demo provisioning, issue individual credentials, configure TLS and Secure cookies, configure shared rate limiting across instances, and review data retention. Real payments, dispatch and street-level routing require separate integrations.
