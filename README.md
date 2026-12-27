# DriveGo Vercel-ready Car Rental

A responsive car rental demo with a Vercel-hosted frontend, serverless booking API, persistent Turso Cloud (libSQL) database, price calculations, double-booking prevention, and password-protected admin APIs.

## Deploy on Vercel (first-time setup)

1. Extract the ZIP. Upload the **contents** of the DriveGo-Vercel folder (including api, lib, worker, scripts, drizzle, package.json and vercel.json) to a new GitHub repository, preferably private.
2. Open https://turso.tech/ and create a Turso Cloud database using the libSQL engine. Obtain its database URL and auth token. Do not commit or share the token.
3. Initialize the empty database: run the SQL statements in `drizzle/setup.sql` in Turso’s SQL editor. Alternatively, from a Windows PowerShell terminal in the extracted folder, use:
   ```powershell
   npm install
   $env:TURSO_DATABASE_URL="YOUR_DATABASE_URL"
   $env:TURSO_AUTH_TOKEN="YOUR_DATABASE_TOKEN"
   npm run db:setup
   ```
   The setup command is idempotent. Do not paste real credentials in public chats or commit them to Git.
4. Open https://vercel.com/new and sign in with GitHub. Import your new repo. If you uploaded a nested folder instead of its contents, set Root Directory to DriveGo-Vercel.
5. Under Environment Variables, add:
   - `TURSO_DATABASE_URL`: your real Turso database URL
   - `TURSO_AUTH_TOKEN`: your real Turso database token
   - `ADMIN_PASSWORD`: create a unique random secret, at least 24 characters. Keep it private.
6. Use Framework Preset **Other** and Node.js 24.x. The included vercel.json declares the build and output directories. Select Deploy. Use the URL Vercel provides.
7. Test your demo: open the homepage, check the car list, submit a test booking using fictional details, open Admin dashboard with your password, and confirm/cancel the test booking.

## Run locally

Node.js 24 LTS or newer is required. Use the local SQLite server:

```powershell
$env:ADMIN_PASSWORD="your-own-long-random-test-password"
node server.mjs
```

Open http://127.0.0.1:3000 and keep the terminal running. The local database is created automatically in `data/` and excluded from Git. Local and hosted database records are separate.

## Build and tests

```sh
npm install
npm run build
npm test
```

The tests run against temporary SQLite data through the core API and Vercel adapter; no production database is changed.

## Important

This is a project demo, not a production rental service. No payments are collected. The admin endpoints reject requests without the configured password; the password is not stored in client code. Before accepting real customers, add production identity management, abuse prevention/rate limiting, customer privacy controls, and operational processes.

Docs: https://vercel.com/docs/git · https://vercel.com/docs/functions · https://vercel.com/docs/marketplace-storage · https://docs.turso.tech/turso-cloud
