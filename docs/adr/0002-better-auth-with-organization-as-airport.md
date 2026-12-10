# Better Auth, with organization = airport

Authentication and users run on Better Auth inside the NestJS API, not on hand-rolled JWT access and refresh tokens, so sessions, email invites, password reset and 2FA come from maintained plugins instead of our own security code. Its organization plugin models the tenant: **one organization is one airport**, and airport roles (Airport Admin, ATC, Finance, Management, and Operator for portal users, see ADR-0004) are organization member roles. Super Admin is a separate system role from the admin plugin, and system roles and airport roles are never mixed. On each request the API sets the Postgres RLS tenant (`app.airport_id`) from the session's active organization inside the Prisma transaction.

## Considered Options

- **Hand-rolled JWT access/refresh tokens** (the earlier plan): full control, but we would own token rotation, revocation, invites, reset and 2FA ourselves.

## Consequences

- The NestJS integration (`@thallesp/nestjs-better-auth`) is community-maintained: pin its version and keep it behind our own auth module so it can be swapped.
- Sessions are cookies, so the frontend and API must share a parent domain (see ADR-0003).
- Socket.IO handshakes authenticate with the same session and join one room per airport.
- Better Auth's tables are created by our Prisma migrations, like every other table.
