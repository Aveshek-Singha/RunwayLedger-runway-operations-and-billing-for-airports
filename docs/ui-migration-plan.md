# RunwayLedger UI migration plan

**Decision proposed for the first release**\
Bring the demo’s typography, photography, navigation and task layouts into the existing Next.js application. Keep all 13 URLs and the current NestJS, Better Auth and PostgreSQL behavior. Prove the design on a signed-in read-only workflow before changing forms that control Movements or money.

**Baseline** · 17 December 2026 · [origin/main at 312825a](https://github.com/Aveshek-Singha/RunwayLedger-runway-operations-and-billing-for-airports/tree/312825a923d31b7783a705cc01d593ddf8f24f59). This is a source review and implementation plan. The branch containing the report download fix was excluded from the baseline. Recheck the diff against current main when starting each ticket.

**Design reference** · The local, Git-ignored `ui-prototype/` contains the proposed direction in `landing.html`, `dashboards.js`, `workspace.css`, `product.css`, `evidence.js` and `product-plan.md`. Its browser checks cover the static simulation only. Capture reference images and bring reviewed assets into tracked paths before depending on them in CI. A fresh clone must build with that folder absent.

## What the first working release should do

1. A visitor sees the airport photography, a short explanation of who uses the product and **Sign in**. Only a dedicated public demo offers **Follow a sample flight**. Keep the photographed location separate from the selected Airport.
2. After authentication, Home shows only accessible Airports and tasks. The switcher stays available on working pages. Users can return to a bookmarked tool, including an existing fragment link. Preserve the no-membership and no-active-Airport states.
3. ATC sees the two clearance queues first. Management can inspect them without mutation controls. A dated Movement opens its event trail. Finance can follow that Movement to its Invoice, inspect pricing and return to the same results.
4. Finance sees open balances in the document currency. Management can reconcile issued revenue and credits through Reports. A report shows exactly which scope its download links will request.

**First milestone** · Build a preview of the new shell, one queue row, an input, a status badge and a detail drawer. Then deliver the actual sign-in → Home → Movement history → detail → Back journey on both designs, using the same session and reads. Keep correction controls functional. This tests responsive navigation, data scope and keyboard return before replacing transaction layouts.

## Design and implementation decisions

| Area | Where to implement | What must remain true |
| --- | --- | --- |
| Visual foundations | [design.md](../design.md), [UI tokens](../packages/ui/src/styles/tokens.css), [style entry](../packages/ui/src/styles/index.css), [preview](../apps/ui-preview/src/app/screens/page.tsx) | The current Wayfind guide specifies Chivo Mono, cobalt, square edges and stepped motion. Review and document the replacement alongside token changes. Scope new variables under a theme attribute. Keep the existing default while migrating. |
| Type and imagery | Package licensed local fonts with the theme. Use Geist for reading, Instrument Serif sparingly in headings and IBM Plex Mono for identifiers and times. Put reviewed imagery and credits in the web app. | Verify attribution and redistribution terms against the demo credits. Include notices, fallback fonts, readable BDT symbols, reserved image dimensions and a neutral fallback for unknown Airports. Load the first hero image first. Keep photos, slideshows and decorative animation out of critical queue data. |
| Shared controls | [UI exports](../packages/ui/src/index.ts), [AppShell](../packages/ui/src/components/app-shell.tsx), [screen helpers](../apps/web/src/app/screen.tsx) | Preserve existing props, native form semantics, labels, row headers, confirmations, focus restoration, busy states and toasts. Extend shared controls where needed. Keep route-specific composition in CSS Modules. Test a drawer with a nested confirmation and Escape. |
| Identity and navigation | [AppFrame](../apps/web/src/app/app-frame.tsx), [navLinks](../apps/web/src/app/nav-links.ts), [access lookups](../apps/web/src/app/access-load-error.tsx) | Keep the bare sign-in layout, session pending/error states, sign-out, Airport switcher and real member role. Derive desktop, mobile and shortcut actions from the same permissions. Keep the API guards and tenant isolation authoritative. |
| Page behavior | Existing route modules under [apps/web/src/app](../apps/web/src/app) | Keep each route’s data owner, validation, request handlers, timers and cleanup. Pass data and callbacks into the chosen layout. Mount one layout at a time. Switching viewport must never remount a payment form or duplicate a socket. |
| Data access | [Web API helper](../apps/web/src/lib/api.ts), [shared contracts](../packages/contracts/src), existing controllers | Keep credentialed reads, no-store behavior, schema validation, error details, Airport timezone and minor-unit arithmetic. Every new read or field needs a separate contract and authorization review. |

Use the prototype as a visual reference. Leave its hash router, DOM scripts, generated flights, session storage, role picker, synthetic weather and radar, reset/checkpoint tools, fake confirmations and CSV generator in the sandbox. Keep the design gallery in `apps/ui-preview`. Do not expose production data to the gallery.

### Route and permission inventory

The three dashboard names describe task views. Keep the real route names and existing destinations. Use the task label first so a returning user can still find **Live board**, **Invoices** and **Reports**.

| Existing URL | Proposed presentation | Access and behavior to preserve |
| --- | --- | --- |
| `/` | Public landing, then Airport chooser and role home. Panorama is the Management summary. | Resolve session before showing public or private actions. Keep API status, retry, role links and access to the shared catalogue for signed-in users without an Airport. Super Admin gets directory tasks. |
| `/sign-in` | Photo and compact sign-in panel | Preserve manual email/password, pending and error paths, demo discovery via `/demo`, demo-disabled builds and return to Home. |
| `/arrivals` | Tower with landing and take-off queues, then request and post-clearance work | ATC records steps. Management reads. Preserve all four working sections plus both request forms, parked Arrival selection, delay reasons, runway restrictions and stand assignment. |
| `/movements` | Dated list and event detail | All Airport roles read. ATC alone corrects passengers or cargo with reason. Preserve event order, original and corrected values, times, identity and independent list/detail retries. |
| `/invoices` | Ledger summary, filters and document detail | Finance only. Preserve pending pricing, drafts, manual line history, issue confirmation, payments, all Credit Note modes, balances and both PDF downloads. |
| `/reports` | Applied scope, results and downloads | Operations reports for ATC, Management and Airport Admin. Revenue reports for Finance and Management. Keep all nine types, every table and three file formats. |
| `/exchange-rates` | Effective-date lookup and rate history | Finance adds and corrects rates. Management and Airport Admin read. Keep the admin audit link, missing rate state and same-date replacement behavior. |
| `/tariffs` | Version comparison and rule editor | Airport Admin. Preserve every rule, effective interval, approver, version creation and locks after use. Keep the existing tariff editor. |
| `/configuration` | Runways, status history, operating windows and audit | Airport roles read. Airport Admin edits and sees the audit log. Keep Airport-local times, server conflicts, retire confirmations and `#audit-log`. |
| `/airport-registry` | Stands, Operators and aircraft | Airport Admin. Keep Airport-scoped records, relationships, validation, retirement and historical references. |
| `/aircraft-types` | Shared catalogue | All signed-in users read. Super Admin alone edits. Preserve global scope even when no Airport is active. |
| `/admin/users` | Team, membership and role review | Airport Admin. Preserve membership checks after changes, removal confirmation, self-access changes and server rejections. |
| `/admin/airports` | Global Airport directory | Super Admin. Keep Airport creation and admin assignment separate from working in an Airport. Directory access grants no implicit operational access. |

### Dashboard data decisions

| Demo feature | Safe first implementation | Follow-up if required |
| --- | --- | --- |
| Panorama | Management Home can link to permitted summaries. Use [LiveBoard](../packages/contracts/src/live-board.ts) for queue counts and authorized report data for applicable totals. Show unavailable or empty distinctly. | Add typed summaries for any missing statistics or trends. Avoid parsing localized report labels or downloading full lists to calculate KPIs. No invented weather, aircraft positions or percentage comparisons. |
| Tower | Reuse the existing board read and Socket.IO refresh path. Display both queues in the exact [server order](../apps/api/src/arrivals/live-queue.ts) of emergency, priority, oldest request, then ID. | A radar needs a verified position source and separate review. Keep the queue usable without it. |
| Ledger | Use [Invoice](../packages/contracts/src/invoices.ts) and [balance](../packages/contracts/src/payments.ts) records joined by Invoice ID. Group outstanding by currency. Offer an outstanding filter on issued documents with positive balances. | A collected-by-period tile or trend needs a reliable, scoped aggregate. Current balances cannot reconstruct historical collections. Keep credits owed to Operators visible. |
| Connected details | Use `DraftInvoice.movementId` and the authorized Movement history endpoint. A Finance-only reverse link resolves the Invoice within the active Airport. | If paging makes lookup incomplete, add an authorized lookup by Movement ID. Actor display names require approved data. History currently supplies `actorId`. |
| Reports | Keep the existing [report query and response](../packages/contracts/src/reports.ts). Display the Airport, timezone, applied dates, Operator, applicable runway and currency units returned. | The demo’s currency selector has no matching query field on main. Add it only with coordinated server filtering and export tests. |

## Delivery sequence

Each row is a proposed review unit. Split independent routes into separate tickets if they need different owners. Existing issue references identify overlapping work. Check current owners before touching those files. Start each implementation branch from freshly fetched `origin/main`, claim the ticket and keep one ticket per branch and pull request.

| Order | Delivery | Required proof before enabling |
| --- | --- | --- |
| 0 · Baseline | Capture the 13 existing pages, role matrix, request traces and representative downloads on a clean test database. Add missing regression tests before changing markup. | Baseline checks pass or existing failures are recorded and isolated. Identify whether [PR 68](https://github.com/Aveshek-Singha/RunwayLedger-runway-operations-and-billing-for-airports/pull/68) and [PR 57](https://github.com/Aveshek-Singha/RunwayLedger-runway-operations-and-billing-for-airports/pull/57) have landed. Both were open at review. |
| 1 · Foundations | Add the scoped theme and representative states in the UI preview. Review and update the design guide. | Existing theme is unchanged. Both preview and web build from tracked sources. The new controls pass keyboard, contrast and small-screen checks. |
| 2 · Access and Home | Migrate public landing, sign-in, shell, Home and recovery states. Coordinate #59 and #61. | Sign-in works with demo enabled and disabled. Test no membership, multiple Airports, sign-out, expired session, failed switch and direct entry to every role’s pages. |
| 3 · Connected history | Deliver the read-only journey and dated detail first. Preserve correction behavior. Add demo-only guidance on the seeded day. Coordinate #60 and #64. | A repeated flight number resolves by Movement ID. Back restores filters, position and focus. Restricted roles never fetch Invoice details. |
| 4 · Reports and Panorama | Resolve #58 against the merged code before changing download controls. Coordinate #65. Migrate report results, then enable Management summaries with known data. | For each report and format compare the applied request, rendered result and exported file on frozen test data. Verify no financial fetches from ATC. |
| 5 · Tower | Move queues ahead of forms, expose connection and last successful refresh separately, then restyle ATC commands. Coordinate #62 and #63. | One active subscription. Test out-of-order responses, reconnect, failure, stale results, priority order and every valid Arrival and Departure transition. |
| 6 · Ledger | Migrate read-only balances, status and pricing first, then existing issue, Payment and Credit Note forms. Coordinate #66. Complete the two-way link. | Reconcile documents against Reports. Exercise every mutation with two tabs, timeout, replay and a later rate change. Validate PDFs. |
| 7 · Administration | Deliver exchange rates and tariffs, then configuration and registry, then catalogue, users and directory. Review each permission boundary separately. | Editors retain every field, rule and audit path. Affected Airport, entity and change are visible before confirmation. Read-only users keep their current access. |
| 8 · Release | Repeat performance checks from step 0. Coordinate #67 before introducing pagination. Rehearse fallback, enable by route group and remove old layouts only after acceptance. | No lost task, unexplained request, cross-Airport state, duplicate write, mismatched download or inaccessible critical action remains. |

## Regression tests that protect the workflows

### First ticket · Capture behavior before changing styles

Add browser tests for the actual web app using an isolated fixture. Keep these tests independent of CSS selectors and chosen fonts. Use accessible names, record IDs from the fixture and assertions on visible outcomes. Run the same cases with the old and new layouts. Save sanitized screenshots and a comparison of request methods, paths, relevant keys, counts and resulting records. Exclude credentials, session cookies and personal data.

| Test | Action on main | Condition for accepting the new layout |
| --- | --- | --- |
| Access | Load a protected link signed out, sign in, change Airport and sign out again. | No previous Airport content survives. A denied task never sends a protected command. |
| History | Select one dated Movement, inspect a correction, return to the list, then open another record. | Same IDs, events, values and order. One detail read per selection under the same conditions. |
| Operations | Use a test Airport with at least five waiting requests, a priority flight, an emergency and a blocked runway. Disconnect and reconnect during a refresh. | Both queues keep server order, unavailable choices stay disabled and no second listener or duplicate command appears. |
| Finance | On a disposable draft, add and remove a manual charge, issue once, record a partial payment and credit the remaining amount. Replay a timed-out submission. | Same document numbers, stored conversion, audit history and balance. Each business action posts once. |
| Reporting | Run a report, edit an unapplied filter, then reapply and download in every format. | Baseline failures are recorded against #58. The new view passes the corrected behavior before rollout. |

Keep the baseline ticket free of production visual changes. If a case exposes an existing defect, link a separate fix and require a passing case before enabling that workflow.

### Workflow-specific checks

**Startup and recovery.** Test a delayed API, a failed demo discovery request, an empty account list and a failed access lookup. Keep manual sign-in usable. Show progress during a slow read and offer a targeted retry. Preserve the intended authorized task. A read retry must never submit credentials again or replay a pending business command.

**Identity and switching.** Exercise signed out, signed in without membership, all four Airport roles and Super Admin. Include a user with different roles at two Airports. Use slow responses to switch DAC → CXB during a read, during an open detail and after a role change. Clear or remount scoped content on user, Airport or role change. Ignore old responses, clean up timers and sockets, and invalidate stale confirmations. A failed switch must never show the previous data beneath the new Airport name. Check denied links and authenticated API denials independently.

**Connected walkthrough.** Keep real authentication for every step. On a fresh dedicated demo database use the 16 November 2026 Airport date. Review DAC101 as ATC, then authenticate as Finance and inspect its Invoice. Use Management for Daily revenue. Repeat with CXB101. Use stable IDs in the current authorized context. Treat context in a URL as untrusted. Test missing, malformed, retired and foreign IDs. Never pass credentials, amounts or role grants in a URL. Reseeding preserves edits, so use a disposable fixture for repeatable comparisons.

**Tower.** Preserve the request-version guard, disconnect cleanup, `movements:changed` invalidation and manual refresh in [arrivals/page.tsx](../apps/web/src/app/arrivals/page.tsx). A connected socket alone cannot establish data freshness. Retain the last successful rows with a stale warning when refresh fails. Test the unavailable-runway reasons, emergency and priority order, hold or wait, clearance, landing, assignment and take-off. Keep focus on the selected record across refresh. After an uncertain write, refresh and review before retrying.

**Finance.** Keep [invoice filters](../apps/web/src/app/invoices/invoice-filters.ts) based on the Movement’s Airport-local date. Revenue uses issue dates and Credit Note posting dates. Use the server pricing result, tariff version, tax, manual lines and issue-time exchange rate. Preserve missing pricing and unnumbered drafts. Cover zero, positive, negative and unavailable balances. Exercise required payment reference, method and exact minor units. Keep [submission keys](../apps/web/src/app/invoices/submission-key.ts), in-flight guards, latest Credit Note check and full, amount and line selections. Never automatically resend a write after a timeout or change its key merely because a drawer was reopened.

**Reports.** Keep editable filters separate from the successful applied query. A changed or invalid form must clearly identify the previous results and prevent ambiguous downloads. Reapply, retry, switch role and switch Airport during a pending run. Only the current result can provide links. Exercise CSV, XLSX and PDF for live queue, holding, Movements, clearances, peak traffic, daily revenue, date-range revenue, Operator revenue and aircraft billing. Verify request-date treatment and disabled runway filter for live queue, its ten-second refresh and cleanup, multiple billing tables, decimals and timezone edges. A later server export may include newly posted records. Identical snapshots would require server support.

**Clean fixture assertions**\
Invoice 1 has BDT 115.00 issued, BDT 25.00 paid and BDT 90.00 due. Invoice 2 has USD 0.46 issued and USD 0.08 credited, leaving USD 0.38 at the stored rate of BDT 125 per USD. Daily revenue is BDT 172.50 issued less 10.00 credited, giving 162.50 net. Payments affect collection and balance separately. Both Airports have the same totals, so also check flight prefixes, identifiers and network scope.

**Visual and interaction checks.** Compare both layouts using the same fixture at 360, 390, 768 and 1366 × 768, plus desktop zoom at 200%. Verify AA contrast, 44px targets, a visible skip link and focus, keyboard-only traversal, Escape, screen-reader labels, status announcements, reduced motion and readable long names and amounts. Keep five waiting rows visible at laptop size when the fixture permits. Avoid hiding critical actions in hover states. Check loading, empty, error, retry, denied, stale, success and missing-image states. Recheck print and downloaded documents separately.

## Verification and rollout

Use Node 24 and the repo’s own isolated database and ports. The static preview and this worktree’s Next.js dev server both normally use port 3002. Move or stop the preview before starting the web app. The UI catalogue runs on 3003. Use the setup in the [README](../README.md) and [parallel work guide](agents/parallel-work.md). Run the demo seed only against a dedicated demo database. Never enable public demo credentials in a normal deployment.

Run the following on the implementation branch with the test database configured. Confirm DB-backed tests actually ran.

```sh
pnpm install --frozen-lockfile
pnpm db:up
pnpm --filter @runwayledger/api db:migrate
pnpm typecheck
pnpm test
pnpm build
```

Extend `nav-links.spec.ts`, `page-text.spec.ts`, the Invoice filter, money and submission-key suites, the UI package tests and affected API end-to-end tests. Add browser coverage for the critical journeys above. Keep the current semantic assertions when changing markup. Record the main SHA, flags, role, test data, screenshots, request counts, console errors and actual download comparisons in each review.

Measure cold and warm Home, queue refresh, long Movement and Invoice lists, and export latency at identical row counts before and after migration. Compare median and p95 over repeated runs on the same environment. Fail for duplicate subscriptions, per-row network requests, or user-visible regressions. Agree numeric budgets from the baseline. Static demo timings are unsuitable for this comparison.

**Proposed rollout** · Use one server-controlled, default-off allowlist of enabled route groups resolved consistently for the initial render and hydration. Keep theme styling scoped to the selected layout. Start in the UI catalogue, then internal staging, dedicated demo and a limited production cohort. Test the old shell with newly styled pages and the reverse only where those combinations are supported. Otherwise make the shell a prerequisite. Assign a release owner and get acceptance from Operations, Finance and administration before expanding.

**Rollback** · For a wrong Airport, permission leak, incorrect amount, duplicate command, wrong export or blocked operational task, halt expansion immediately. Disable the affected group and dependent views, or redeploy the last verified web build. Restore the old UI on the next safe navigation. Reconcile any uncertain writes from authoritative records before asking users to retry. Recheck sign-in, switching, queues, balances and downloads. Visual rollback does not undo an issued document. Keep schema changes outside layout tickets so reverting the web release requires no data rollback.
