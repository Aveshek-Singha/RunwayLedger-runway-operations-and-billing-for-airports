# RunwayLedger integration test report

## Summary

Verified the DAC golden path for runway configuration, registry, membership, Tariffs, Exchange rates, ATC Movements, Management live updates, Finance billing, and reporting. The rebuilt billing flow and all 27 rebuilt report exports reconciled against the screen and API. All 44 direct browser route and role observations passed. The stress checks recorded eight passes, two failures, and one case covered at the API. The two Critical billing defects produce duplicate financial records from concurrent submissions. They are tracked in #51 and #52.

The original baseline was 379 tests. This follow-up started from 383 passing tests. The closeout below records the final run and the checks left open.

## Baseline

Baseline collected on 12 December 2026 from the starting commit of the integration branch. All six tasks from `pnpm typecheck` passed. The API suite ran against the local Postgres database.

| Workspace | Test files | Passed | Failed |
|---|---:|---:|---:|
| `@runwayledger/api` | 19 | 279 | 0 |
| `@runwayledger/web` | 5 | 30 | 0 |
| `@runwayledger/contracts` | 2 | 5 | 0 |
| `@runwayledger/ui` | 11 | 65 | 0 |
| `@runwayledger/ui-preview` | 0 | 0 | 0 |
| **Total** | **37** | **379** | **0** |

The UI preview workspace has no test task.

## Browser setup and sign-in

The built-in browser opened `http://localhost:3001` and displayed **API is up**. It observed `/health`, `/api/auth/get-session`, and `/demo` on the local API. The sign-in page showed demo buttons for four roles at each Airport.

1. Open `/sign-in`.
2. Select **Show demo accounts**.
3. Select **Airport Admin** under **Dhaka (DAC)**.

Expected the DAC Airport Admin home page. The sign-in page remained open and displayed **Invalid email or password**. The browser recorded a request to `/api/auth/sign-in/email`. The API log recorded `Invalid password` at the same time. The browser view used for this check did not show the HTTP status or raw response body.

The demo seed only hashes the configured password for a new user. See `apps/api/src/demo/seed-demo.ts:50` and `apps/api/src/demo/seed-demo.ts:54`. Existing accounts keep their credentials after reseeding. The local DAC Airport Admin sign-in was blocked until the demo credential reset.

### Demo credential reset

With approval, reset the credential password for each of the eight seeded DAC and CXB demo users to the configured demo password. The reset used the app’s Better Auth context and verified all eight stored hashes. It changed only the password fields for the eight matching credential rows. The reset ran from standard input and left no script in the worktree.

Signed in as the DAC Airport Admin through the demo button in the built-in browser. The home page showed the Airport Admin role, DAC as the active Airport, and the Airport Admin navigation. The earlier sign-in rejection was a local setup issue.


### Step 1 and Super Admin coverage

| Feature | Role | Browser status | API coverage |
|---|---|---|---|
| Create an Airport | Super Admin | Not testable: needs a typed password | Verify in Step 4. Existing baseline coverage in `apps/api/src/airports/airports.e2e.spec.ts`. |
| Add the Airport’s first Admin | Super Admin | Not testable: needs a typed password | Verify in Step 4. Existing baseline coverage in `apps/api/src/airports/airports.e2e.spec.ts`. |
| Refuse Airport-scoped access | Super Admin | Not testable: needs a typed password | Verify in Step 4. Existing baseline coverage in `apps/api/src/tenancy/tenant-isolation.e2e.spec.ts` for the active-Airport endpoint. |

The endpoint matrix has one row per controller endpoint. The four DAC Airport roles signed in through the demo buttons. The Management live board showed Dhaka, Asia/Dhaka, a live connection, and read-only clearance queues. Management’s Reports page offered five operations reports and four revenue reports.

### Step 2 browser evidence

| Feature | Role | Airport | Status | Evidence |
|---|---|---|---|---|
| Runways and history | Airport Admin | DAC | Pass | Created 18/36 as Open, changed it to Maintenance, and retired it. The API list retained the runway and its retirement timestamp. The expanded history and API both showed Open at 13:03:28 and Maintenance at 13:03:50 local time. The audit log recorded retirement at 13:04:00. |
| Operating hours | Airport Admin | DAC | Pass | Changed Saturday opening from 00:00 to 00:01. The screen and API both showed Saturday 00:01–24:00, with the other six windows preserved. |
| Stands | Airport Admin | DAC | Pass | Added A09. The API returned it as an active stand. |
| Operators and aircraft | Airport Admin | DAC | Pass | Created domestic Operator QIT with default BDT and registered IT-DAC-01 against that Operator and the QDEM catalogue entry. The API returned the matching Operator and Aircraft type IDs. |
| Tariff versions | Airport Admin | DAC | Pass | Created a version effective 2026-12-12. The previous version ended at that boundary. The API confirmed a Landing charge of 1,000 paisa per 1,000 kg and the Parking charge edit from 5,000 to 6,000 paisa per local night. |
| Users and roles | Airport Admin | DAC | Pass | Added the four existing CXB demo users to DAC in the four corresponding roles. Changed the test membership of the CXB Finance user to Management and removed that DAC membership. The API confirmed each list change. The other three additions provide accounts for Airport switching. |
| Exchange rates | Finance | DAC | Pass | Entered 122.50 BDT per USD effective 2026-12-12. The form result and API lookup matched. |

Browser data comparisons used the local API’s read responses in a separate tab. The built-in browser’s request inventory exposed URL evidence for the app calls.

### ATC and Finance golden path

| Feature | Role | Airport | Status | Evidence |
|---|---|---|---|---|
| Arrival hold, clearance and stand | ATC | DAC | Pass | IT801 requested landing with 37 passengers. Clearing the seeded DAC202 occupied runway 17/35. IT801 held with reason Runway occupied. After DAC202 landed, IT801 cleared and landed on 17/35 and went on stand A09. API history showed the same five states in order. |
| Paired Departure | ATC | DAC | Pass | IT802 paired with IT801 at A09. While IT803 had clearance on 17/35, IT802 waited at stand for Runway occupied. API history showed Take-off requested, Waiting at stand, Cleared for take-off and Departed, in that order. |
| Emergency and priority queue | ATC | DAC | Pass | IT804 entered first with Priority. IT805 entered later with Emergency and appeared above IT804 both on screen and in the live-board response. |
| Live updates in a second tab | Management | DAC | Pass for the displayed live update | Opened the viewer while the API session was Management, verified Live, then signed ATC into the action tab. Clearing IT805 removed it from the Management tab in about one second while IT804 stayed visible. No reload or navigation occurred and the viewer still displayed Management without a write form. Both tabs share the browser’s cookie jar. This observation covers the live subscription and the visible update. |
| Movement correction | ATC | DAC | Pass | Corrected IT801 from 37 to 38 passengers. API event 6 and the screen showed the same old and new values, ATC actor ID and reason. Its timestamp was 13:12:06 Dhaka time. |
| Invoice drafts and overnight Parking charge | Finance | DAC | Pass | IT801 used a 22,000 kg Aircraft type at BDT 10 per 1,000 kg. The API and screen showed BDT 220.00 subtotal, 33.00 VAT and 253.00 total. The paired same-day IT802 had no per-night charge. IT803 departed after picking up the seeded DAC101 from stand A01. Across 26 Dhaka midnights, 26 × BDT 60.00 yielded 1,560.00, plus 234.00 VAT, for a total of BDT 1,794.00. The API and screen matched. |
| Manual line, removal and repricing | Finance | DAC | Pass | A BDT 20.00 manual line brought the subtotal to 240.00 and total to 276.00. Removing it and repricing restored the total to BDT 253.00. The issued response retained the removal actor, timestamp and reason. |
| Issue Invoice | Finance | DAC | Pass | IT801 became issued Invoice 3 at BDT 253.00. The API and browser agreed. |
| Download Invoice 3 PDF | Finance | DAC | Pass | The browser downloaded `invoice-3.pdf` from `GET /airports/:airportId/invoices/:id/pdf`. |
| Inspect Invoice 3 PDF | Finance | DAC | Pass | Verified the file from Downloads using text extraction. See the reconciliation below. |

One test-generated request for Departure history used an undefined identifier and received an error response. The request was corrected to use the response’s `movementId`, and the API then returned the expected history. No product failure was established by that request.



### Reconciliation of the two Invoice amounts

| Amount | Document and Movement | Reconciliation |
|---|---|---|
| BDT 253.00 | Issued Invoice 3, Arrival IT801, Operator Integration Domestic | 22 units of 1,000 kg MTOW × BDT 10.00 = BDT 220.00 Landing charge. VAT at 15% is BDT 33.00. |
| BDT 1,794.00 | Unnumbered draft Invoice for Departure IT803, Operator Demo Domestic | 26 Parking nights × BDT 60.00 = BDT 1,560.00 Parking charge. VAT at 15% is BDT 234.00. |

IT803 paired with the seeded Arrival DAC101 at stand A01. Movement history and the API put DAC101 on stand at **09:05:00 on 16 November 2026** (`2026-11-16T03:05:00.000Z`) and recorded IT803 departing at **13:10:06.893 on 12 December 2026** (`2026-12-12T07:10:06.893Z`). Both displayed timestamps use Asia/Dhaka. The stay crossed 26 local midnights, from 17 November through 12 December inclusive. This agrees with the Tariff’s per-Parking-night rate and the pricing engine’s local-date subtraction in `apps/api/src/pricing/pricing-engine.ts:111`. `GLOSSARY.md:49` places the Parking charge on the matching Departure Invoice. The Parking charge is BDT 1,560.00 before VAT. BDT 1,794.00 is the draft total. Both Invoice amounts and the 26-night count reconciled.

The separate Departure paired with IT801 was IT802. The pair reached stand and departed on 12 December and incurred zero per-night Parking charges.

**PDF check for Invoice 3.** The downloaded `invoice-3.pdf` names Invoice 3, Dhaka (VGHS / DAC), Integration Domestic, Arrival IT801 and BDT. The Landing charge line shows 22 units at BDT 10.00 for BDT 220.00. The PDF shows 15% VAT of BDT 33.00 and BDT 253.00 total. These values match the screen and the API. The PDF uses a compact basis label for the screen’s “Per 1,000 kg MTOW.” The file was read directly from Downloads.

### Credit Note and Payment checks

| Check | Result | Screen, API and file evidence |
|---|---|---|
| Partial Credit Note | Pass | Credit Note 2 credited BDT 30.00 against Invoice 3. The screen and API agreed on document numbers, amount, currency and reason. Available credit and the outstanding balance became BDT 223.00. |
| Over-credit | Pass | Tried BDT 224.00. The page displayed “Credit Note exceeds the Invoice's remaining amount”. The API list still contained only Credit Note 2 for this Invoice. |
| Credit Note PDF | Pass for printed values | `credit-note-2.pdf` in Downloads names Credit Note 2, Invoice 3, Airport VGHS (Dhaka/DAC), the local issue time, the adjustment reason and BDT 30.00 credited. These match the page and API. The PDF omits the Operator, which is available on the parent Invoice as Integration Domestic. This was an amount-only credit with no selected lines or separate VAT line in the Credit Note response. |
| Partial Payment and overpayment | Pass | Recorded BDT 80.00 with reference LOCAL-IT801-PARTIAL. BDT 253.00 − 30.00 − 80.00 = BDT 143.00. Tried BDT 144.00 and the page displayed “Payment exceeds the Invoice's outstanding balance”. The balance endpoint and the screen both stayed at BDT 143.00. |

### Reports and downloaded files

Finance ran all four revenue reports. Management ran all five operations reports and all four revenue reports. The filter date was 12 December 2026, the Operator was Integration Domestic, and the runway was 17/35 when the report supports it. The live queue disables the runway filter because queued Movements have no assigned runway.

| Report | Reconciled screen and API data | CSV | Excel | PDF |
|---|---|---|---|---|
| Live clearance queue | IT804, one requested Arrival with zero delay minutes | Pass | Pass | Pass |
| Average holding before landing clearance | One held Arrival, average 0.04 minutes | Pass | Pass | Pass |
| Aircraft Movement report | IT801 Arrival and IT802 Departure, both on 17/35 | Pass | Pass | Pass |
| Landing and take-off clearances | IT801 and IT802, with 0.04 and 0.03 minutes and the Runway occupied reason | Pass | Pass | Pass |
| Peak traffic analysis | Two Movements at 13:00, on Saturday and in Winter | Pass | Pass | Pass |
| Daily revenue | BDT 253 issued, 30 credited, 223 net | Pass | Pass | Pass |
| Date-range revenue | BDT 253 issued, 30 credited, 223 net | Pass | Pass | Pass |
| Operator revenue | Integration Domestic, BDT 253 issued, 30 credited, 223 net | Pass | Pass | Pass |
| Aircraft billing | IT801, Invoice 3, Landing charge BDT 220, VAT BDT 33, total BDT 253, Credit Note 2 for BDT 30, Payment BDT 80, net revenue BDT 223 | Pass | Pass | Pass |

All 27 report files were read from Downloads. The CSV rows, Excel sheets and rows, and PDF report headings and tables matched the filtered API data and visible rows. Empty exported cells correspond to the on-screen dash. Payments reduce the outstanding balance to BDT 143.00. Net revenue remains BDT 223.00 after the Credit Note.

The report files identify Airport time in the PDF header. They omit the Airport name or code as a dedicated report field. The route and screen identify the selected Airport as DAC. The aggregate and operations reports do not carry the full Invoice document fields. Aircraft billing includes the Operator, Invoice and Credit Note numbers, charge lines, VAT, totals, and currency in its detail tables. The test compared fields according to each report’s table and noted fields absent from its output.

### Step 3 evidence blocker

Step 2 is complete under the approved Super Admin and file-reading exceptions. The built-in browser exposes API request URLs and console logs. Its available diagnostics did not expose the Network panel or access to the original request and response bodies. Both standard inspector shortcuts left the page unchanged. Direct reads of local API JSON were possible and were used for the Step 2 comparisons.

Step 3 originally required Network panel evidence. The approved fallback used browser observations where available and exact HTTP status and JSON body assertions in the API integration suite.

### Step 3 browser role and layout checks

Request URLs, browser console logs, visible state, and directly opened API read responses are available in the built-in browser. The Network panel and original request/response capture are unavailable. The exact HTTP statuses and bodies for refusal checks will be captured in Step 4 integration tests, as approved.

All four DAC roles were signed in through the demo controls. Each role opened all 11 protected feature routes directly at the 1,440 px viewport. All 44 feature-route observations matched the expected page-access rules, with 25 allowed views and 19 visible refusals. The feature table below splits the two report families into separate rows. The API refusal assertions are listed in the endpoint matrix.

| Feature | Role | Result | Browser or API evidence |
|---|---|---|---|
| Live clearance board | Airport Admin | Pass | Expected refusal |
| Live clearance board | ATC | Pass | ATC actions |
| Live clearance board | Finance | Pass | Expected refusal |
| Live clearance board | Management | Pass | Read-only board |
| Movement history | Airport Admin | Pass | Read |
| Movement history | ATC | Pass | Read and correct |
| Movement history | Finance | Pass | Read |
| Movement history | Management | Pass | Read |
| Invoices, Credit Notes and Payments | Airport Admin | Pass | Expected refusal |
| Invoices, Credit Notes and Payments | ATC | Pass | Expected refusal |
| Invoices, Credit Notes and Payments | Finance | Pass | Finance tools |
| Invoices, Credit Notes and Payments | Management | Pass | Expected refusal |
| Operations reports | Airport Admin | Pass | Allowed |
| Operations reports | ATC | Pass | Allowed |
| Operations reports | Finance | Pass | Expected refusal |
| Operations reports | Management | Pass | Allowed |
| Revenue reports | Airport Admin | Pass | Expected refusal |
| Revenue reports | ATC | Pass | Expected refusal |
| Revenue reports | Finance | Pass | Allowed |
| Revenue reports | Management | Pass | Allowed |
| Runways and operating hours | Airport Admin | Pass | Read and edit |
| Runways and operating hours | ATC | Pass | Read |
| Runways and operating hours | Finance | Pass | Read |
| Runways and operating hours | Management | Pass | Read |
| Tariff versions | Airport Admin | Pass | Read and edit |
| Tariff versions | ATC | Pass | Expected refusal |
| Tariff versions | Finance | Pass | Expected refusal |
| Tariff versions | Management | Pass | Expected refusal |
| Exchange rates | Airport Admin | Pass | Lookup |
| Exchange rates | ATC | Pass | Expected refusal |
| Exchange rates | Finance | Pass | Lookup and enter |
| Exchange rates | Management | Pass | Lookup |
| Stands, Operators and aircraft | Airport Admin | Pass | Read and edit |
| Stands, Operators and aircraft | ATC | Pass | Expected refusal |
| Stands, Operators and aircraft | Finance | Pass | Expected refusal |
| Stands, Operators and aircraft | Management | Pass | Expected refusal |
| Users and roles | Airport Admin | Pass | Read and edit |
| Users and roles | ATC | Pass | Expected refusal |
| Users and roles | Finance | Pass | Expected refusal |
| Users and roles | Management | Pass | Expected refusal |
| Airports | Airport Admin | Pass | Expected refusal |
| Airports | ATC | Pass | Expected refusal |
| Airports | Finance | Pass | Expected refusal |
| Airports | Management | Pass | Expected refusal |
| Aircraft type catalogue | Airport Admin | Pass | Read |
| Aircraft type catalogue | ATC | Pass | Read |
| Aircraft type catalogue | Finance | Pass | Read |
| Aircraft type catalogue | Management | Pass | Read |
| Create an Airport or add its first Airport Admin | Super Admin | Not testable: needs a typed password | API success covered by the Airports spec |
| Airport-scoped routes | Super Admin | Not testable: needs a typed password | Exact refusal covered by the Endpoint refusals spec |

The shell showed exactly the allowed page links for each role. The sign-in page and home were also checked. No document-level horizontal overflow was measured at either 1,440 px or 360 px. Each protected route was measured at 360 px under an applicable DAC role, with an expected refusal for the Super Admin page. The Super Admin browser exception still applies. This was a page-width check. Mobile interaction coverage is pending. No warnings or errors were captured during the sampled role navigation.

On the runway retirement dialog, Enter opened the dialog, focus began on Cancel, Escape dismissed it, and focus returned to the triggering button. No runway was retired during the keyboard check. The full keyboard-only business flow remains pending.

The next browser-specific check calls for requests from the developer console. The built-in browser exposes console logs and has no console input surface. The following sections record the checks completed after that limitation was identified.

### Authorization integration coverage and browser fixture reset

The targeted tenancy suite passed all 12 tests. The added assertions exercise Invoice lists and balances, Movement history lists, operations and revenue reports, and the Invoice and Credit Note PDF route guards using synthetic identifiers. They assert exact JSON refusal bodies and HTTP 401, 403 or 404 as applicable. This coverage checks Airport and role authorization before document handling.

The targeted run reset the local browser fixtures. The built-in browser displayed “No demo Airports are available,” and a direct read of the local `GET /demo` returned `{"airports":[]}`. The local database still existed, but the prior demo accounts, Super Admin, IT801, and IT803 were absent. The existing API test setup in `apps/api/src/test/global-setup.ts:21` truncates users and Airports with cascading deletes before running. Selecting a single spec still invokes it. This is a test setup issue. The earlier browser evidence and Downloads files remain available.

Executable injection payload checks were left unrun. Test-only authorization assertions were added without attempting to exploit a live form.

### After restoring the local demo credentials

The full suite reseeded DAC and CXB. Restored the configured passwords of the eight seeded accounts through Better Auth and recreated the original local Super Admin from the existing environment settings. The earlier golden-path transactions were not reconstructed.

A DAC Airport Admin saved an Operator named `পরীক্ষা বিমান ✈️`. The built-in browser displayed the same Bengali text and emoji after a reload, with no alert or browser console errors.

Navigated directly in the built-in browser to these port 4001 paths under the seeded CXB Airport while signed in to DAC.

| DAC role | CXB GET route suffix | Browser response body |
|---|---|---|
| Finance | `/invoices` | `{"statusCode":404,"message":"Airport not found","error":"Not Found"}` |
| Finance | `/reports/revenue/daily-revenue` | Same 404 body |
| Management | `/movements` | Same 404 body |
| Management | `/reports/movements` | Same 404 body |
| Finance | `/invoices/:id/pdf` with a synthetic ID | Same 404 body |
| Finance | `/invoices/:id/credit-notes/:noteId/pdf` with synthetic IDs | Same 404 body |

The browser showed the JSON status code field. The API integration assertions independently verified the transport status and full JSON body. Browser substitution of existing CXB document IDs into DAC record links and executable injection strings were outside the checks run here.

### Tests added and verified

| File | Coverage | Commit |
|---|---|---|
| `apps/api/src/tenancy/tenant-isolation.e2e.spec.ts` | Exact HTTP status, JSON body and content type for document and report refusals across Airport scope, signed-out sessions, the wrong Airport role, and Super Admin | `2292472` |

This first expansion passed all six typecheck tasks and 382 tests across 37 files, up from 379. The API passed 282, the web passed 30, contracts passed 5, and UI passed 65. Subsequent results are in Final verification.

### Isolated API test database

Created `runwayledger_claude_test` on the local Compose Postgres and applied all 20 migrations. Both Prisma URLs were overridden in the migration command process only. The browser still uses `runwayledger_claude`. Test commands receive the isolated database URLs through their shell environment, and the local `.env` continues to point at the browser database.

## Defects

### Critical · Duplicate Payment reduces an Invoice balance twice

DAC Finance. Open issued Invoice 3 in two tabs with BDT 70.00 outstanding. Enter BDT 1.00, Bank transfer and reference `KB901-ONE-TRANSFER` in both. Double-click **Record payment** in one tab and click it in the other. Expected BDT 69.00 remaining. The balance endpoint returned an Invoice entry with `balanceMinor: 6800` and `currency: "BDT"`. The two browser submissions used `POST /airports/:airportId/invoices/:id/payments`. The original POST response statuses and bodies were unavailable.

`apps/api/src/invoices/payments.service.ts:21` locks the calculation, then line 34 creates a Payment for each request within the available balance. The contract supplies no replay identifier.

Minimal failing assertion for the existing issued-Invoice fixture, starting at BDT 70.00 and using two Finance sessions.

```ts
const record = (session: Agent) => session.post(`${invoicePath}/payments`)
  .set("Origin", ORIGIN)
  .send({ amountMinor: 100, method: "Bank transfer", reference: "KB901-ONE-TRANSFER" });
await Promise.all([record(firstFinance), record(secondFinance)]);
const { body } = await firstFinance.get(`${invoicesPath}/balances`).expect(200);
expect(body.invoices.find((row: { invoiceId: string }) => row.invoiceId === invoiceId))
  .toMatchObject({ currency: "BDT", balanceMinor: 6900 });
```

Ticket [#51 · Prevent duplicate Payment recording across tabs](https://github.com/Aveshek-Singha/RunwayLedger-runway-operations-and-billing-for-airports/issues/51).

### Critical · Duplicate Credit Notes reduce the creditable amount twice

DAC Finance. Open issued Invoice 3 in two tabs. Prepare the same BDT 2.00 amount-only credit and reason `One local credit request` in each tab. Double-click one confirmation and click the other. Expected one new Credit Note. The list response contained two rows, numbers 3 and 4, each with `amountMinor: 200`. Both submissions used `POST /airports/:airportId/invoices/:id/credit-notes`. The original POST response statuses and bodies were unavailable.

`apps/api/src/invoices/credit-notes.service.ts:16` locks the Airport, then lines 46–57 check the remaining amount and allocate a number to each accepted request. Amount-only requests have no replay identifier.

Minimal failing assertion for an issued-Invoice fixture with at least BDT 4.00 available and two Finance sessions.

```ts
const confirm = (session: Agent) => session.post(creditPath).set("Origin", ORIGIN)
  .send({ mode: "amount", amountMinor: 200, reason: "One local credit request" });
await Promise.all([confirm(firstFinance), confirm(secondFinance)]);
const { body } = await firstFinance.get(creditPath).expect(200);
expect(creditNoteSchema.array().parse(body).filter((note) =>
  note.reason === "One local credit request")).toHaveLength(1);
```

Ticket [#52 · Prevent duplicate partial Credit Notes across tabs](https://github.com/Aveshek-Singha/RunwayLedger-runway-operations-and-billing-for-airports/issues/52).

These snippets express the expected behavior against the existing fixtures. The browser reproductions supplied the failure evidence. The snippets were not run or committed.

## Rebuilt keyboard and export checks

After isolating API tests, recorded DAC Arrival KB901, parked it on A02, and completed paired Departure KB902. Used keyboard inputs for the ATC movement commands, Invoice issuance, Credit Note, Payment, and billing PDF downloads. Prepared the Aircraft fixture through the standard registry UI. The browser and API agreed on Invoice 3 for KB901 at BDT 115.00 including BDT 15.00 VAT, and the KB902 draft at BDT 0.18 including BDT 0.02 VAT. Credit Note 2 credited BDT 15.00, BDT 101.00 was refused, and a BDT 30.00 Payment left BDT 70.00 outstanding. The subsequent BDT 71.00 Payment was refused.

Parsed both rebuilt document PDFs and all 27 rebuilt report files from Downloads. Normalized each exported table and compared it to the corresponding screen and JSON data. All matched. For the reconstructed run before concurrency probes, revenue showed BDT 115.00 issued, BDT 15.00 credited and BDT 100.00 net. Aircraft billing showed the BDT 30.00 Payment separately. This run used the existing demo Tariff. The earlier 26-night check used an explicitly configured per-night Tariff.

## Browser stress results

| Check | Result | Evidence |
|---|---|---|
| Invoice issue from two tabs | Pass | One issued KB902, number 4. Issued sequence remained 1–4. |
| Payment from two tabs | Fail | Duplicate reference reduced the balance twice. |
| Credit Note from two tabs | Fail | Two amount-only Credit Notes were recorded. |
| Arrival clearance and landing | Pass | Two submitted actions per stage yielded one clearance on 17/35 and one Landed event for KB903. |
| Departure clearance and recording | Pass | Two submitted actions per stage yielded one clearance and one Departed event for KB904. |
| Tariff create from two tabs | Pass | Exactly one version effective 13 December 2026. |
| Sign-out from the other tab | Pass | The staged form lost its write controls. Back and Forward did not restore them during the check. |
| Stale Airport | Pass | Switched the shared session from CXB to DAC. The staged CXB stand write returned “Airport not found”. The stand was absent after refresh. |
| Refresh during staged form | Pass | Refresh cleared the draft and no record was created. |
| API stopped and restarted | Pass for recovery | Refresh while the API was stopped showed “Could not refresh the live board”, “Failed to fetch”, and Retry. On restart the board returned to Live in Asia/Dhaka before the manual Retry click could land. |
| Missing Tariff and Exchange rate | API coverage | Existing Arrival suite covers pending pricing without a Tariff and refusal without consuming an Invoice number when the required Exchange rate is missing. |

## Real CXB document checks

CXB ATC completed Departure TST620 from Stand A01 on runway 17/35. CXB Finance issued the BDT 36,372.19 Invoice and a BDT 2.00 partial Credit Note. The browser displayed Credit Note 3. The PDF links provided the real record IDs. After signing in as DAC Finance via the demo button, the DAC Invoice list contained no TST620.

| Request as DAC Finance | Result in the built-in browser |
|---|---|
| `GET /invoices/<CXB Invoice ID>` and `GET /invoices/<CXB Invoice ID>/credit-notes/<CXB Credit Note ID>` on port 3001 | Both displayed “404” and “This page could not be found.” The web renders Invoice and Credit Note details inline on `/invoices`. These paths have no record detail handler. The web server logged 404 for each. |
| `GET /airports/<DAC ID>/invoices/<CXB Invoice ID>/pdf` and `GET /airports/<DAC ID>/invoices/<CXB Invoice ID>/credit-notes` | Both displayed `{"message":"Invoice not found at this Airport","error":"Not Found","statusCode":404}` |
| CXB Credit Note PDF under the foreign Invoice ID or an actual DAC Invoice ID with the DAC Airport prefix | Both displayed `{"message":"Credit Note not found for this Invoice","error":"Not Found","statusCode":404}` |
| Both actual PDF links with the original CXB Airport prefix | Both displayed `{"message":"Airport not found","error":"Not Found","statusCode":404}` |

The browser showed no foreign document data or PDF bytes in these responses. The API integration test independently asserts HTTP 404, JSON content type and the exact response bodies for the real-document refusal routes.

## Export inspection

Read 18 CSV and 18 Excel report files from Downloads without opening them in a spreadsheet application. A CSV parser found no unescaped text cells beginning with `=`, `+`, `-` or `@`. Numeric values were treated as numbers for this check. Parsing the Excel worksheet XML found no formula cells. The CSV exporter checks leading formula markers on string values in `apps/api/src/reports/report-export.ts:18`. This inspection covers the downloaded report data. It does not establish how every input would behave if submitted to a form.

## Automated text and export checks

The defensive checks run as tests to make HTTP statuses, round-tripped strings, and output file contents directly assertable. They use inert text and inspect the workbook archive without opening it in a spreadsheet application.

| Spec | Coverage | Commit |
|---|---|---|
| `apps/api/src/security/injection.e2e.spec.ts` | Real HTTP routes preserve an Operator name with a leading symbol, Movement correction and manual-line reasons with Unicode, and Payment and Credit Note text. Invalid stand and aircraft identifiers return field-level 400 responses. Invoice and Credit Note PDFs contain their printable sample text. The test opens all nine report routes in CSV, Excel and PDF, checks every workbook for formula cells, and verifies escaped CSV and string-typed Excel cells for reports that show the Operator name. | `0f33c7b` |
| `apps/api/src/reports/report-export.spec.ts` | The shared serializer apostrophe-prefixes inert text beginning with each of the four formula markers in CSV and stores those values as Excel string cells. | `1e2aa13` |
| `apps/web/src/lib/text-rendering.spec.ts` | React renders inert angle-bracket text, quotes, ampersands and Unicode through the shared DataTable. The source guard scans JavaScript and TypeScript under `apps/web/src` and `packages/ui/src` for the two raw HTML insertion APIs. | `a6a8892` |

The follow-up in `apps/web/src/app/page-text.spec.ts` (`45a8119`) mounts the actual Invoice, Movement history, live board, registry, reports, and Airport users pages in a simulated DOM with fixture responses and an inert socket. The Invoice page exercises Credit Note details and the Payment form. The tests verify literal text in the applicable fields and no script or image elements. The API test (`0ccd087`) reads the four tables before and after its inert-text fixture and verifies exactly one Invoice, Payment, Credit Note, and Movement was added in the fixture Airport. Airport-scoped counts exclude concurrent fixtures in the shared test database.

## Tests added

| File | Coverage | Commit |
|---|---|---|
| `apps/api/src/tenancy/endpoint-refusals.e2e.spec.ts` | 72 protected controller operations, with exact JSON and status for applicable refusals | `bad142d` |
| `apps/api/src/invoices/departure-invoices.e2e.spec.ts` | Actual Invoice and Credit Note PDFs and list isolation, and issued pricing schema checks in the paired Arrival and Departure through revenue test | `7a38467` |
| `apps/web/src/app/invoices/invoice-money.spec.ts` | Minor-unit parsing, validation, currency and credit-balance formatting | `936e0b4` |

The chain in `0d0bbe1` uses concurrent issuance and checks that the Credit Note, Payment and outstanding balance reconcile to the revenue report. The existing Arrival suite uses `Promise.all` to verify that two Arrivals cannot both reserve one runway. The two billing concurrency regressions remain in the defect section as failure snippets.

## Final verification

| Workspace | Original baseline | Before closeout | Before automated text checks | Final passed |
|---|---:|---:|---:|---:|
| API | 279 | 283 | 356 | 360 |
| Web | 30 | 30 | 33 | 43 |
| Contracts | 5 | 5 | 5 | 5 |
| UI | 65 | 65 | 65 | 65 |
| UI preview | 0 | 0 | 0 | 0 |
| **Total** | **379** | **383** | **459** | **473** |

The isolated full suite passed all 473 tests across 43 files, up from 467 before the page-rendering follow-up. Both database URLs were set to `runwayledger_claude_test` for the test command. Typecheck passed all six tasks. The production build passed. The automated text checks required no dev servers. The shared database stack was left running.

## Not covered

- The exact executable and destructive payload sweep remains unrun. Page rendering and database row counts are covered for inert fixtures. Behavior after submitting the executable inputs has no result.
- The built-in browser did not expose the original Network-panel bodies or transport statuses. Integration tests assert exact JSON and status for controller refusals. The browser verified the visible recovery from an API outage, which completed automatically before manual Retry could be exercised.
- Invoice pricing and Credit Notes have response schemas. Other web response shapes use TypeScript types with no exported runtime schema on this branch. Their coverage is based on response values and document formats. The matrix lists the remaining generated authentication and socket behavior separately from the controller refusal coverage.
- Super Admin browser checks are **Not testable: needs a typed password**. Existing API tests create an Airport and add its first Admin. The new suite asserts refusal on its Airport routes.
- Mobile coverage measured page width at 360 px. A complete mobile interaction and bad-input sweep remains open. Existing API cases cover missing Tariff and Exchange rate, skipped steps and already-recorded actions.
- The optional browser test package was skipped.
