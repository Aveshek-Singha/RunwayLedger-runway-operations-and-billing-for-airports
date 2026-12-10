# Tenant isolation: a tenant role under row-level security, set per transaction

Every per-Airport query runs inside a transaction that first runs `SET LOCAL ROLE runwayledger_app` and `set_config('app.airport_id', <active Airport>, true)`. Each per-Airport table has row-level security policies keyed on `app.airport_id`, and `runwayledger_app` is neither a table owner nor `BYPASSRLS`, so Postgres hides other Airports' rows even from a query that forgets its `WHERE` or is handed another Airport's ID. We switch role because RLS never applies to superusers and, without `FORCE`, not to table owners either: the local and CI connection is a superuser, and on Neon it is the owner. A policy without the role switch would look right and protect nothing.

The Airport always comes from the session's active Airport (ADR-0002), never from a route parameter. One guard (`ActiveAirportGuard`, `@AirportScoped()`) is the API's own check, in front of row-level security: it confirms the user is still a member of the active Airport (reading under that Airport's RLS), and a route that names an Airport (`:airportId`) must name the active one or it is not found. `TenantDatabase.run()` is the only way to open a tenant transaction.

## Considered Options

- **RLS policies alone, on the existing connection**: no role management, but bypassed silently by superusers and owners, which is what we connect as.
- **A separate login role and a second connection pool for tenant queries**: same isolation, but two connection strings on every host and twice the connections against Neon's free-tier limit.
- **Application-level filtering only** (`where: { airportId }` everywhere): every query must remember, and one that forgets leaks another Airport's data.

## Consequences

- Each new per-Airport table's migration must enable row-level security, add a policy on its `airport_id`, and grant `runwayledger_app` the privileges it needs. A table without a grant fails loudly (permission denied) rather than leaking.
- Better Auth and Super Admin work run as the connecting role, outside RLS: Better Auth must read sessions and memberships across Airports, and Super Admin is not in any Airport. Nothing but review stops other code from injecting `PrismaService` (the owner connection) for per-Airport data, so code touching per-Airport tables should take `TenantDatabase` instead.
- `SET LOCAL` and `set_config(..., true)` end with the transaction, so pooled connections (including Neon's pooler in transaction mode) never carry one request's Airport into the next.
- The migration grants `runwayledger_app` to the migrating role so that role can `SET ROLE` to it; the API must connect as that same role or one with the grant.
