## Problem

Two Finance tabs at Dhaka confirmed the same BDT 2.00 partial Credit Note against Invoice 3. The Credit Note list showed two new documents, numbered 3 and 4, both for BDT 2.00 and the same reason.

## Reproduction

1. Sign in as DAC Finance and open the same issued Invoice in two tabs.
2. Prepare a BDT 2.00 partial amount and enter the reason `One local credit request` in each tab.
3. Open both confirmation dialogs. Double-click the final confirmation in one tab while confirming in the other.
4. Reopen Credit Notes. Expect one new document for the operation.

Each submission went to `POST /airports/:airportId/invoices/:id/credit-notes`. The subsequent list returned Credit Notes 3 and 4 with `amountMinor: 200` for each. The original POST status and body were unavailable in the built-in browser.

## Cause

`apps/api/src/invoices/credit-notes.service.ts:16` serializes the requests, and lines 46–57 allocate and persist a number for each amount within the remaining creditable balance. Amount-only credits have no replay identifier. The selected-line check does not apply to this mode.

## Acceptance criteria

- Repeating one partial Credit Note operation produces one document and deducts credit once.
- Independent credits remain possible and numbering stays consecutive.
- A concurrent replay test verifies the persisted Credit Notes and the amount credited.
