# RunwayLedger

Runway operations and billing for Airports.

## Run the public demo locally

Use Node 24, pnpm and Docker Compose. Use a dedicated demo database with no real Airport or user data. The demo accounts can change sample data within their Airport roles.

1. Copy `.env.example` to `.env` and fill in a private `BETTER_AUTH_SECRET`. Use the local Upstash emulator settings already in the example.
2. Set `DEMO_PASSWORD` to a dedicated sample password of 12–128 characters in `.env`. To show the demo account picker, set `NEXT_PUBLIC_DEMO_PASSWORD` to the same value in `apps/web/.env.local`. That value is public in the browser bundle. Use it only for these sample accounts.
3. Install, start the backing services, apply migrations and seed.

   ```sh
   pnpm install
   pnpm db:up
   pnpm --filter @runwayledger/api db:migrate
   pnpm --filter @runwayledger/api db:seed
   ```

4. Start the API with `pnpm --filter @runwayledger/api dev` and the web app with `pnpm --filter @runwayledger/web dev --port 3000` in separate terminals. Set `NEXT_PUBLIC_API_URL` in `apps/web/.env.local` to match the API. If you use different ports, adjust the two URLs and `PORT` to match.
5. Open the web app, choose **Sign in**, then **Show demo accounts**. You can also sign in manually as `dac.management@demo.runwayledger.example` or `cxb.management@demo.runwayledger.example` with the password from step 2. Replace `management` with `finance`, `atc`, or `airport_admin` to try the other roles.

At either Airport, select **Reports** as Management. The sample history is dated **16 November 2026** in Airport time. Use that date for the daily revenue report. Each Airport shows BDT 172.50 issued, BDT 10.00 in Credit Notes, and BDT 162.50 net revenue. The live queue has one held Arrival.

You can rerun the seed command without duplicating Invoices or replacing sample edits. It leaves existing demo passwords in place. It refuses to take over an existing Airport with the same IATA or ICAO code.

## Hosted demo

Use a dedicated database and configure `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` on the API host. Run migrations and the seed separately before starting the app. Set `NEXT_PUBLIC_DEMO_PASSWORD` on the web host before building it.

The API allows ten email sign-in attempts and thirty demo discovery requests per client per one-minute window. If deploying behind a reverse proxy, set `TRUSTED_PROXY_HOPS` to the verified proxy count only when the network enforces that path and the proxy sanitizes forwarded addresses. The default uses the direct peer address. Deployment probes can call `/health` and `/health/ready` as usual.
