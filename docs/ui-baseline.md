# UI migration baseline

Phase 0 records the existing application before any production styling changes. The starting revision is [312825a](https://github.com/Aveshek-Singha/RunwayLedger-runway-operations-and-billing-for-airports/tree/312825a923d31b7783a705cc01d593ddf8f24f59). The [migration plan](ui-migration-plan.md) defines the subsequent phases and rollout.

## Browser coverage

The browser suite in `apps/web/e2e` exercises the actual web app and API with disposable PostgreSQL data. It covers all 13 routes, Airport switching and role boundaries, signed-out and no-membership states, dated history, the two ATC queues, Finance balances and PDFs, and nine reports in CSV, Excel and PDF. CSV and Excel cells are compared with the returned report tables. PDF checks compare titles, columns and representative values. The live queue includes a changing clock, so its CSV and Excel checks verify the column heading. All formats check the applied query scope. [Screenshots, request traces and download hashes](ui-baseline/evidence/) are saved with credentials and email addresses excluded.

The write test completes an Arrival and linked Departure, records a correction, adds and removes a manual charge, issues an Invoice, retries a payment after a simulated lost response, and creates partial and full credits. It leaves business records in the disposable database. The performance fixture adds 500 issued invoices, 500 completed Movements and eight waiting requests, including an emergency and a priority request. The large-queue test checks priority order and disconnect recovery.

An existing correction-editing race is tracked in [#78](https://github.com/Aveshek-Singha/RunwayLedger-runway-operations-and-billing-for-airports/issues/78). The deterministic regression test is marked as an expected failure until that issue is fixed. Remove the marker when the correction draft survives the pending history response.

The no-membership catalogue loads successfully, but the session shell also calls the active-member-role endpoint without an active Airport and receives HTTP 400. [#79](https://github.com/Aveshek-Singha/RunwayLedger-runway-operations-and-billing-for-airports/issues/79) tracks that unnecessary request. The traces record console error categories and uncaught page error counts. Expected sign-in failures and simulated network interruptions also appear in the traces.

## Recorded results

On the production web build with Node 24.24.0, the core browser run reported 17 expected results, including the known failure, with two opt-in tests skipped. Both opt-in tests passed separately against the performance fixture. The workspace checks passed with package concurrency set to one. The API suite ran 374 tests against a separate database. No production UI or API code changed in this phase.

The following timings are the local baseline in milliseconds. They include browser rendering for page loads. Queue refresh ends when the response completes, and export timing ends when the response body is read. The [individual samples](ui-baseline/evidence/performance.json) use 5 runs for cold Home and lists, and 10 for warm Home, refresh and export. The fixture contained 511 Movements and 502 Invoices. The list tests made five list requests each across five navigations.

| Task | Median | p95 |
| --- | ---: | ---: |
| Cold Home | 1138.5 | 1292.1 |
| Warm Home | 562.1 | 628.0 |
| Queue refresh | 478.3 | 701.8 |
| Movement list | 965.1 | 1137.8 |
| Invoice list | 5304.6 | 5527.0 |
| CSV export | 388.0 | 534.5 |

## Local setup

Use Node 24 and follow the [parallel work guide](agents/parallel-work.md). Create a private `.env` from `.env.example`. Use a disposable database, an unused API port and a matching `WEB_ORIGIN`. Set `DEMO_PASSWORD` to a local-only password. In `apps/web/.env.local`, set `NEXT_PUBLIC_API_URL` to the API origin and `NEXT_PUBLIC_DEMO_PASSWORD` to the same local-only password for the demo discovery test. Never use these demo settings in a normal deployment.

The following PowerShell example uses the isolated ports 4012 and 3012. Set the database URLs in the private environment before migrating and seeding.

```powershell
pnpm install --frozen-lockfile
pnpm db:up
docker compose exec -T postgres createdb -U runwayledger runwayledger_ui_test
$env:DATABASE_URL = 'postgresql://runwayledger:runwayledger@localhost:5432/runwayledger_ui_test'
$env:DIRECT_DATABASE_URL = $env:DATABASE_URL
pnpm --filter @runwayledger/api db:migrate
pnpm --filter @runwayledger/api db:seed
Get-Content apps/web/e2e/fixtures.sql | docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U runwayledger -d runwayledger_ui_test
```

Start the API with `PORT=4012` and `WEB_ORIGIN=http://localhost:3012`, and start the web app with `pnpm --filter @runwayledger/web dev --port 3012`. Run the browser suite from a terminal with the same private environment available.

```powershell
pnpm --filter @runwayledger/web exec playwright install chromium
$env:BROWSER_MUTATIONS = '1'
pnpm --filter @runwayledger/web test:browser
```

Set `BROWSER_EVIDENCE=1` for screenshots and optionally `BROWSER_EVIDENCE_DIR` to save screenshots and sanitized JSON outside the ignored test-results folder. `BROWSER_BASE_URL` and `BROWSER_API_URL` override the default local origins. The write test requires local origins and explicit opt-in.

For performance, create a separate `runwayledger_ui_benchmark` database, migrate and seed it, then apply `apps/web/e2e/benchmark-fixture.sql` with the same `psql` command. Point the API at that database and set `BROWSER_BENCHMARK=1` and `BROWSER_LARGE_FIXTURE=1` for the benchmark and queue tests. Compare the same database, build mode, browser and machine before and after each migration. The benchmark records individual samples, median and p95. Cold means a fresh browser context with an authenticated session.

Run `pnpm typecheck`, `pnpm test` and `pnpm build` with a **separate test database**. The API test setup truncates tables in `DATABASE_URL`. Never point it at the browser fixture or a shared database. On machines with limited resources, use `pnpm test --concurrency=1` and `pnpm build --concurrency=1`.
