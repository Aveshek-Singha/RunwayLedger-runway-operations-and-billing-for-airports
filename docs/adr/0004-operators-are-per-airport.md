# Operators are per-Airport; portal users get one membership per Airport

An **Operator** record belongs to exactly one **Airport**: Biman at DAC and Biman at CXB are two separate Operators, even if they share an ICAO code. An Operator portal user is a member of each Airport's organization (ADR-0002) with the `operator` role and a link to that Airport's Operator record; they see only that Operator's Movements, Invoices and Credit Notes, and switch Airports by switching their active organization. We chose this because every row then belongs to exactly one Airport (the one exception, Aircraft types, is ADR-0005), which keeps row-level security and the "one Airport's data is never shared" rule simple.

## Considered Options

- **One global Operator shared across Airports**: gives Biman a single combined view, but puts a row outside every tenant and forces cross-Airport access rules into RLS. Not needed for v1; revisit if a multi-Airport Operator asks for a combined view.
- **Operator users outside the organization model** (a separate login type): avoids extra memberships, but duplicates sessions, invites and roles that Better Auth already gives us.

## Consequences

- A user who works for one Operator at two Airports needs an invite from each Airport.
- Any future cross-Airport Operator view is new work: a read-only view that joins Operators by ICAO code, not a change to the per-Airport records.
