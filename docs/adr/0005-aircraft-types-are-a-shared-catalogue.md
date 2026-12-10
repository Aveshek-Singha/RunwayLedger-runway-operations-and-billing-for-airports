# Aircraft types are a shared catalogue, the one exception to per-Airport data

Every other record belongs to exactly one Airport (ADR-0004), but Aircraft types (ICAO code, MTOW, seats) are a single global catalogue that Super Admin maintains and every Airport reads. An A320's MTOW is a fact about the aircraft, not about an Airport; keeping a copy per Airport would mean each Airport retyping it, and two Airports could charge different weight-based amounts for the same aircraft by mistake.

## Consequences

- Aircraft type rows have no airport ID and sit outside the per-Airport row-level security; Airport users can read them but not change them.
- Invoices must not depend on the catalogue staying the same: an invoice line keeps the MTOW it was priced on, so a later catalogue correction never changes an issued Invoice.
