# Hosting on one parent domain, secrets in host environments

The frontend runs on Vercel at `app.<domain>` and the API on Render at `api.<domain>`, with Postgres on Neon and Redis on Upstash, all in or near Singapore and all starting on free tiers. Buying a domain is required, not optional: `*.vercel.app` and `*.onrender.com` are different sites, so Better Auth's session cookies (ADR-0002) would be third-party and blocked by browsers, while a shared parent domain makes them first-party (`SameSite=Lax`, `Secure`, cookie domain `.<domain>`). Resend also needs that domain verified to email real users. Secrets live only in each host's environment settings, GitHub Actions secrets and a gitignored local `.env`, with no separate secrets-manager tool.

## Considered Options

- **No domain, proxying API calls through Next.js rewrites**: works for REST, but Vercel rewrites don't carry WebSockets, so Socket.IO would need its own short-lived bearer token. More moving parts than a cheap domain.
- **A secrets manager (Proton Pass CLI)**: dropped as an extra tool with no need at this size.

## Consequences

- Vercel Hobby is non-commercial only: move to Pro, and Render to a paid instance (no sleep), before the first paying customer.
- Factory agents never run with production secrets in their environment; they use test or dev keys only.
- A `.env.example` lists every variable, and the API validates its env with zod at startup so a missing one fails fast.
