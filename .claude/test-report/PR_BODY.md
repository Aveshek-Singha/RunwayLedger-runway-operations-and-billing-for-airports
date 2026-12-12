## Summary

```text
Role and Airport guards → exact refusals on 72 protected controller operations
Arrival and Departure → Invoice issue → Credit Note and Payment → revenue and balance
Real CXB billing documents → DAC Finance receives 404
Literal input and report text → HTTP validation, React escaping and typed export cells
```

## Evidence

- Original baseline 379 tests. Integration closeout reached 459 passing tests. The rendering follow-up increased the automated total from 467 to 473 passing tests against `runwayledger_claude_test`. Typecheck and the production build passed.
- The endpoint suite covers signed-out sessions, disallowed roles, the other Airport, and Super Admin on Airport routes. The billing suite covers the full Movement-to-revenue chain, concurrent Invoice issue, available response schemas, and access checks using real billing documents. The web spec covers Invoice money parsing and formatting.
- Browser checks confirmed 44 direct route and role outcomes. DAC Finance could not see CXB Departure TST620’s Invoice or Credit Note in the app, and the PDF and Credit Note list routes refused the real CXB IDs. The DAC live board recovered after the API restarted.
- All 27 rebuilt report exports matched the corresponding screen and API totals. A passive check of 18 CSV and 18 Excel files from Downloads found no unescaped text formula markers or Excel formula cells.
- Automated defensive checks use inert text to assert exact HTTP round-trips and registry validation, inspect Invoice and Credit Note PDFs, and check all nine report routes. The serializer spec asserts apostrophe-prefixed CSV cells and string-typed Excel cells for all four formula-leading characters. The web spec exercises the shared table and guards both source trees against raw HTML insertion APIs. Tests give direct assertions on response data and workbook cell types.
- Six simulated-DOM tests mount the actual Airport pages with fixture data and check that literal text reaches the rendered views without creating script or image elements. The Invoice page also exercises Credit Note details and the Payment form. The API text fixture checks that the four billing and Movement tables remain readable and gain one row each at the test Airport.

| Feature | DAC Airport Admin | DAC ATC | DAC Finance | DAC Management |
|---|---|---|---|---|
| Live clearance board | Refused | ATC actions | Refused | Read-only board |
| Movement history | Read | Read and correct | Read | Read |
| Invoices, Credit Notes and Payments | Refused | Refused | Finance tools | Refused |
| Operations reports | Allowed | Allowed | Refused | Allowed |
| Revenue reports | Refused | Refused | Allowed | Allowed |
| Runways and operating hours | Read and edit | Read | Read | Read |
| Tariff versions | Read and edit | Refused | Refused | Refused |
| Exchange rates | Lookup | Refused | Lookup and enter | Lookup |
| Stands, Operators and aircraft | Read and edit | Refused | Refused | Refused |
| Users and roles | Read and edit | Refused | Refused | Refused |
| Airports | Refused | Refused | Refused | Refused |
| Aircraft type catalogue | Read | Read | Read | Read |

Each result matched the expected access. Super Admin Airport creation and initial Admin assignment are covered at the API. **Not testable: needs a typed password** applies to Super Admin browser coverage.

### Defects

- **Critical** Concurrent submissions can record one Payment twice and deduct the balance twice. [#51](https://github.com/Aveshek-Singha/RunwayLedger-runway-operations-and-billing-for-airports/issues/51)
- **Critical** Concurrent confirmations can issue two amount-only Credit Notes for one intended submission. [#52](https://github.com/Aveshek-Singha/RunwayLedger-runway-operations-and-billing-for-airports/issues/52)

### Remaining coverage

- The exact executable payload sweep remains open. Page rendering, row counts, and export assertions use inert fixtures.
- The browser did not expose the Network panel. Integration tests capture exact HTTP refusals. Automatic live-board recovery occurred before the manual Retry click could be verified.
- Some response shapes have no exported runtime contracts. Those integration tests assert expected fields and use schema parsing where response schemas exist. The optional browser test package was skipped.

[Full report](https://github.com/Aveshek-Singha/RunwayLedger-runway-operations-and-billing-for-airports/blob/test/client-server-integration/.claude/test-report/REPORT.md) · [Endpoint matrix](https://github.com/Aveshek-Singha/RunwayLedger-runway-operations-and-billing-for-airports/blob/test/client-server-integration/.claude/test-report/MATRIX.md)

## Merge Danger

**Door** Two-way

**Blast Radius** Tests

The changes are confined to specs and reports. The local integration suite resets tables during setup, so use the isolated test database.
