# Endpoint and refusal coverage matrix

This matrix lists every HTTP controller endpoint on the integration branch. **Airport** means any role at the active Airport. The API role column reflects the controller and guard rules. The browser column records routes observed in the built-in browser. Its request inventory does not expose the original method, status or response body.

Existing specs below are under `apps/api/src`.

- Airports: `airports/airports.e2e.spec.ts`
- Configuration: `runway-configuration/runway-configuration.e2e.spec.ts`
- Demo: `demo/demo.e2e.spec.ts`
- Departure invoices: `invoices/departure-invoices.e2e.spec.ts`
- Endpoint refusals: `tenancy/endpoint-refusals.e2e.spec.ts`
- Health: `health/health.e2e.spec.ts`
- Members: `airports/airport-members.e2e.spec.ts`
- Movements: `arrivals/arrivals.e2e.spec.ts`
- Rates: `exchange-rates/exchange-rates.e2e.spec.ts`
- Registry: `airport-registry/airport-registry.e2e.spec.ts`
- Revenue: `reports/revenue-reports.e2e.spec.ts`
- Tariffs: `tariffs/tariffs.e2e.spec.ts`
- Tenancy: `tenancy/tenant-isolation.e2e.spec.ts`
- Types: `aircraft-types/aircraft-types.e2e.spec.ts`

| Method | Path | API roles | Web route | Existing specs | Refusal coverage and gaps | Browser URL seen |
|---|---|---|---|---|---|---|
| GET | `/health` | Public | Shell and `/sign-in` | Health | — | Yes |
| GET | `/health/ready` | Public | — | Health | Database unavailable | — |
| GET | `/demo` | Public | `/sign-in` | Demo | Rate limit covered | Yes |
| GET | `/airports` | Super Admin | `/admin/airports` | Airports; Endpoint refusals | Wrong system role and signed out covered | Super Admin browser exception |
| POST | `/airports` | Super Admin | `/admin/airports` | Airports; Endpoint refusals | Wrong system role and signed out covered | Super Admin browser exception |
| POST | `/airports/:airportId/admins` | Super Admin | `/admin/airports` | Airports; Endpoint refusals | Wrong system role and signed out covered | Super Admin browser exception |
| GET | `/airports/:airportId` | Airport | `/arrivals` (Management), `/movements`, `/invoices`, `/tariffs` | Tenancy; Members; Endpoint refusals | Other Airport, signed out, Super Admin covered | Yes |
| GET | `/airports/:airportId/members` | Airport | `/admin/users`, `/tariffs` | Members; Tenancy; Endpoint refusals | Other Airport, signed out, Super Admin covered | Yes |
| POST | `/airports/:airportId/members` | Airport Admin | `/admin/users` | Members; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| PATCH | `/airports/:airportId/members/:userId` | Airport Admin | `/admin/users` | Members; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| DELETE | `/airports/:airportId/members/:userId` | Airport Admin | `/admin/users` | Members; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| GET | `/aircraft-types` | Signed in | `/aircraft-types`, `/airport-registry` | Types; Endpoint refusals | Signed out covered | Yes |
| GET | `/aircraft-types/audit-log` | Super Admin | `/aircraft-types` | Types; Endpoint refusals | Wrong system role and signed out covered | Pending |
| GET | `/aircraft-types/:id` | Signed in | — | Types; Endpoint refusals | Signed out covered | — |
| POST | `/aircraft-types` | Super Admin | `/aircraft-types` | Types; Endpoint refusals | Wrong system role and signed out covered | Pending |
| PATCH | `/aircraft-types/:id` | Super Admin | `/aircraft-types` | Types; Endpoint refusals | Wrong system role and signed out covered | Pending |
| GET | `/airports/:airportId/runways` | Airport | `/configuration` | Configuration; Movements; Endpoint refusals | Other Airport, signed out, Super Admin covered | Yes |
| POST | `/airports/:airportId/runways` | Airport Admin | `/configuration` | Configuration; Movements; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| PATCH | `/airports/:airportId/runways/:runwayId/status` | Airport Admin | `/configuration` | Configuration; Movements; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| POST | `/airports/:airportId/runways/:runwayId/retire` | Airport Admin | `/configuration` | Configuration; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| GET | `/airports/:airportId/runways/:runwayId/status` | Airport | — | Configuration; Endpoint refusals | Other Airport, signed out, Super Admin covered | — |
| GET | `/airports/:airportId/runways/:runwayId/history` | Airport | `/configuration` | Configuration; Endpoint refusals | Other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| GET | `/airports/:airportId/operating-hours` | Airport | `/configuration` | Configuration; Endpoint refusals | Other Airport, signed out, Super Admin covered | Yes |
| PUT | `/airports/:airportId/operating-hours` | Airport Admin | `/configuration` | Configuration; Movements; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| POST | `/airports/:airportId/operating-hours/retire` | Airport Admin | `/configuration` | Configuration; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Pending |
| GET | `/airports/:airportId/audit-log` | Airport Admin | `/configuration` | Configuration; Types; Rates; Registry; Tariffs; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Yes |
| GET | `/airports/:airportId/exchange-rates` | Airport | `/exchange-rates` | Rates; Endpoint refusals | Other Airport, signed out, Super Admin covered | Yes |
| POST | `/airports/:airportId/exchange-rates` | Finance | `/exchange-rates` | Rates; Movements; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| GET | `/airports/:airportId/tariff-versions` | Airport Admin | `/tariffs` | Tariffs; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Yes |
| GET | `/airports/:airportId/tariff-versions/effective` | Airport Admin | — | Tariffs; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | — |
| POST | `/airports/:airportId/tariff-versions` | Airport Admin | `/tariffs` | Tariffs; Movements; Departure invoices; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| PATCH | `/airports/:airportId/tariff-versions/:id` | Airport Admin | `/tariffs` | Tariffs; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| GET | `/airports/:airportId/stands` | Airport Admin | `/airport-registry` | Registry; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Yes |
| POST | `/airports/:airportId/stands` | Airport Admin | `/airport-registry` | Registry; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| PATCH | `/airports/:airportId/stands/:id` | Airport Admin | `/airport-registry` | Registry; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Pending |
| POST | `/airports/:airportId/stands/:id/retire` | Airport Admin | `/airport-registry` | Registry; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Pending |
| GET | `/airports/:airportId/operators` | Airport Admin | `/airport-registry` | Registry; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Yes |
| POST | `/airports/:airportId/operators` | Airport Admin | `/airport-registry` | Registry; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| PATCH | `/airports/:airportId/operators/:id` | Airport Admin | `/airport-registry` | Registry; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Pending |
| POST | `/airports/:airportId/operators/:id/retire` | Airport Admin | `/airport-registry` | Registry; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Pending |
| GET | `/airports/:airportId/aircraft` | Airport Admin | `/airport-registry` | Registry; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Yes |
| POST | `/airports/:airportId/aircraft` | Airport Admin | `/airport-registry` | Registry; Movements; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| PATCH | `/airports/:airportId/aircraft/:id` | Airport Admin | `/airport-registry` | Registry; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Pending |
| POST | `/airports/:airportId/aircraft/:id/retire` | Airport Admin | `/airport-registry` | Registry; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Pending |
| GET | `/airports/:airportId/live-board` | ATC, Management | `/arrivals` | Movements; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Yes |
| GET | `/airports/:airportId/arrivals` | ATC | `/arrivals` | Movements; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Yes |
| GET | `/airports/:airportId/arrivals/options` | ATC | `/arrivals` | Movements; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Yes |
| POST | `/airports/:airportId/arrivals/request-landing` | ATC | `/arrivals` | Movements; Departure invoices; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| POST | `/airports/:airportId/arrivals/:movementId/hold` | ATC | `/arrivals` | Movements; Departure invoices; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| POST | `/airports/:airportId/arrivals/:movementId/clear-to-land` | ATC | `/arrivals` | Movements; Departure invoices; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| POST | `/airports/:airportId/arrivals/:movementId/record-landing` | ATC | `/arrivals` | Movements; Departure invoices; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| POST | `/airports/:airportId/arrivals/:movementId/assign-stand` | ATC | `/arrivals` | Movements; Departure invoices; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| GET | `/airports/:airportId/departures` | ATC | `/arrivals` | Movements; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Yes |
| POST | `/airports/:airportId/departures/request-takeoff` | ATC | `/arrivals` | Movements; Departure invoices; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| POST | `/airports/:airportId/departures/:movementId/wait-at-stand` | ATC | `/arrivals` | Movements; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| POST | `/airports/:airportId/departures/:movementId/clear-for-takeoff` | ATC | `/arrivals` | Movements; Departure invoices; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| POST | `/airports/:airportId/departures/:movementId/record-departure` | ATC | `/arrivals` | Movements; Departure invoices; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| GET | `/airports/:airportId/movements` | Airport | `/movements` | Movements; Tenancy; Endpoint refusals | Other Airport, signed out, Super Admin covered | Yes |
| GET | `/airports/:airportId/movements/:movementId/history` | Airport | `/movements` | Movements; Endpoint refusals | Other Airport, signed out, Super Admin covered | Yes |
| POST | `/airports/:airportId/movements/:movementId/corrections` | ATC | `/movements` | Movements; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| GET | `/airports/:airportId/invoices` | Finance | `/invoices` | Movements; Departure invoices; Tenancy; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Yes |
| GET | `/airports/:airportId/invoices/balances` | Finance | `/invoices` | Movements; Tenancy; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Yes |
| POST | `/airports/:airportId/invoices/:id/payments` | Finance | `/invoices` | Movements; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| POST | `/airports/:airportId/invoices/:id/issue` | Finance | `/invoices` | Movements; Revenue; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| GET | `/airports/:airportId/invoices/:id/pdf` | Finance | `/invoices` | Movements; Tenancy; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| POST | `/airports/:airportId/invoices/:id/credit-notes` | Finance | `/invoices` | Movements; Revenue; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| GET | `/airports/:airportId/invoices/:id/credit-notes` | Finance | `/invoices` | Movements; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| GET | `/airports/:airportId/invoices/:id/credit-notes/:noteId/pdf` | Finance | `/invoices` | Movements; Tenancy; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| POST | `/airports/:airportId/invoices/:id/reprice` | Finance | `/invoices` | Movements; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| POST | `/airports/:airportId/invoices/:id/manual-lines` | Finance | `/invoices` | Movements; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| POST | `/airports/:airportId/invoices/:id/manual-lines/:lineId/remove` | Finance | `/invoices` | Movements; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Exercised in Step 2 |
| GET | `/airports/:airportId/reports/options` | Airport Admin, ATC, Management | `/reports` | Movements; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Yes |
| GET | `/airports/:airportId/reports/:kind` | Airport Admin, ATC, Management | `/reports` (JSON and downloads) | Movements; Demo; Revenue; Tenancy; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | JSON, CSV, Excel, PDF |
| GET | `/airports/:airportId/reports/revenue/options` | Finance, Management | `/reports` | Revenue; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | Yes |
| GET | `/airports/:airportId/reports/revenue/:kind` | Finance, Management | `/reports` (JSON and downloads) | Revenue; Demo; Tenancy; Endpoint refusals | All disallowed Airport roles, other Airport, signed out, Super Admin covered | JSON, CSV, Excel, PDF |

A dash in the web route marks an endpoint with no page caller. Readiness, Aircraft type detail, runway status at a historical time, and effective Tariff lookup have no dedicated page caller. The Exchange rate API admits ATC for lookup, while the web route is limited to Airport Admin, Finance, and Management. The members API admits all four Airport roles for reads, while the users page is limited to Airport Admin.

The controller refusal gaps are closed. The added suite checks exact JSON responses for signed-out sessions, Super Admin on Airport routes, the other Airport with a role otherwise permitted to call the route, and every disallowed role at the active Airport. Wrong-role refusal does not apply to endpoints open to every Airport role. Public endpoints have no session or Airport refusal by design. The Departure Invoices suite additionally asserts the exact 404s for real Invoice and Credit Note IDs at the two document PDF endpoints and the Credit Note list. All three were also observed in the browser while signed in as DAC Finance.

Both report families use a single controller route per family for JSON and CSV, Excel and PDF exports via the format query. Existing suites exercise the five operations kinds and four revenue kinds. The matrix tracks role and Airport refusal coverage at the controller endpoint level.

## Browser calls outside controllers

| Method | Path | Role | Web caller | Existing specs | Refusal coverage and gaps | Browser URL seen |
|---|---|---|---|---|---|---|
| GET | `/api/auth/get-session` | Public session lookup | Shell, access states, home | Types; Tenancy through sign-in and session behavior | Signed-out state should return a null session | Yes |
| POST | `/api/auth/sign-in/email` | Public | `/sign-in` | Tenancy; Demo; shared HTTP helper | Wrong password and rate limit covered | Yes |
| POST | `/api/auth/sign-out` | Signed in | Shell | Tenancy; Movements | Session revocation covered | Yes |
| GET | `/api/auth/organization/list` | Signed in | Shell, home | Tenancy | Signed out | Yes |
| GET | `/api/auth/organization/get-full-organization` | Airport member | Shell, home, gated pages | Tenancy | Other Airport covered | Yes |
| GET | `/api/auth/organization/get-active-member-role` | Airport member | Shell, home, gated pages | Members | Signed out, missing active Airport | Yes |
| POST | `/api/auth/organization/set-active` | Airport member | Shell Airport switcher | Tenancy | Other Airport covered | Pending |
| GET/POST | `/socket.io/` | ATC, Management | `/arrivals` | Movements | Unauthenticated and untrusted origin handshakes covered | Yes |

No unmatched state-changing page action was found in the source inventory. Local filters, panel changes and dialogs can update the page without a server action. Super Admin browser actions are not testable under the typed-password exception. The Airport and Endpoint refusals suites cover the equivalent API behavior.

### Response contracts

Invoice pricing objects in the draft and issued Invoice responses and Credit Note creation and list responses are parsed with `invoicePricingSchema` and `creditNoteSchema` from the contracts package in the full-chain spec. The other response shapes the web consumes, including the enclosing Invoice, Movement state, Payment and balance, report, and registry objects, have no exported response schema on this branch. Their integration specs assert response values and document formats. Exported request schemas do not validate those response envelopes.
