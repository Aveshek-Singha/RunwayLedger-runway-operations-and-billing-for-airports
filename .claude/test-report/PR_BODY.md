## Summary

```text
Airport and role guards → exact document and report refusal responses
Paired Arrival and Departure → issued Invoices → Credit Note and Payment → revenue and balance
Browser evidence → report and two billing issue drafts
```

## Evidence

- **Before:** 379 passing tests. The original test setup and the browser used the same local database.
- **After:** 383 passing tests using a dedicated test database, with typecheck passing. Rebuilt the browser billing flow and compared 27 report exports with the API and screen. The browser check found duplicate Payment and Credit Note records under concurrent submissions.

## Merge Danger

**Door:** Two-way

**Blast Radius:** Tests

Changes are limited to test coverage and report files. Use the isolated database environment when running API tests locally.
