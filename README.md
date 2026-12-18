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

## Android app

BiteRush.apk is a locally signed Android WebView app. It targets API 35 and supports Android 8+ with an up-to-date Android System WebView (Chromium 105+). Transfer the APK to your phone and open it to install. The APK and local signing key are excluded from Git.

Version 1.1 opens the online demo automatically over HTTPS. Install the signed APK over v1.0. No USB or PC connection is needed after installation. Sign in with a cloud account or create a new customer account. Cloud demo passwords are unique and saved only in the ignored .local-online.txt on the provisioning PC. Local SQLite credentials and data are separate. Use fictional contact details only. This is a portfolio demo with simulated payments.

The online APK uses the Supabase project BiteRush (Mumbai). The Edge Function handles requests to https://tmhuesccclltoygaqlbf.supabase.co/functions/v1/biterush and passes session tokens to the PostgreSQL function public.bite_api. Only the service role can execute this function. The database checks active users, hashed expiring session tokens and role permissions. No service credentials are bundled. Session storage lasts for the current WebView session, up to eight hours. SQL is under supabase/migrations and the Edge Function source is under supabase/functions. The gateway accepts guest requests for catalogue, registration and login. Staff are provisioned separately. Local Rust development continues to use SQLite.

Choose **Offline demo** to try the packaged catalogue without internet. The last 30 simulated orders stay on the device and do not sync. Choose **Go online** to reconnect.

### Build on Windows

Use Node 24+, JDK 17, Android SDK Platform 35, Build Tools 35.0.0 and platform-tools. Set JAVA_HOME and ANDROID_HOME to their respective installation roots, or use the project-local SDK under .local-android. For a different Build Tools folder set BITE_BUILD_TOOLS to its absolute path.

```powershell
npm.cmd ci
npm.cmd run android
node android/test.mjs
```

The build compiles Java, packages the Vite assets, aligns the APK and verifies the signature. Retain .local-android/demo.p12 and demo.pass privately to sign compatible updates. This key is for local testing. The smoke test extracts the APK assets and exercises them in mobile Chrome. Run node android/test.mjs --online on the provisioning PC for an additional live login check. Verify permissions, GPS and Maps separately on Android.
