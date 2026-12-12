## Problem

Two Finance tabs at Dhaka recorded the same bank transfer against Invoice 3. Both submissions were accepted, and the balance fell from BDT 70.00 to BDT 68.00. One BDT 1.00 transfer should leave BDT 69.00 outstanding.

## Reproduction

1. Sign in as DAC Finance.
2. Open the same issued Invoice in two tabs. Use an Invoice with more than BDT 2.00 outstanding.
3. In both tabs enter BDT 1.00, method Bank transfer, and the same reference, `KB901-ONE-TRANSFER`.
4. Double-click **Record payment** in the first tab while pressing it in the second.
5. Reopen the balance and Aircraft billing entries.

Both submissions went to `POST /airports/:airportId/invoices/:id/payments`. The browser showed a balance record with `currency: "BDT"` and `balanceMinor: 6800` after the race. The original POST status and body were unavailable in the built-in browser.

## Cause

`apps/api/src/invoices/payments.service.ts:21` serializes balance checks. The create at line 34 records each request that fits the balance. The Payment input and record have no replay identifier.

## Acceptance criteria

- Repeating one Payment operation across tabs records one Payment and reduces the balance once.
- Independent, legitimate Payments can still be recorded.
- A concurrent replay test verifies persisted rows and the balance.
