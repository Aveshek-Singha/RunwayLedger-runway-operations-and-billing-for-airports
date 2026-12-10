# Containerized API, Postgres-in-CI

The NestJS API (with pg-boss in the same process) ships as one Docker image that Render deploys, so local dev, CI and production run the same build. Local dev uses Docker Compose for Postgres and a stand-in for Upstash Redis. CI tests run against a throwaway Postgres container in GitHub Actions, not a Neon branch per PR, because Neon Free caps a project at 10 branches and 100 CU-hours a month, and tests must never be able to touch demo data. The Next.js frontend is not containerized: Vercel builds it natively.

## Considered Options

- **Render's native Node build for the API**: less setup, but production would then build differently from local and CI.
- **A Neon branch per PR or factory run** (the earlier plan): realistic Neon behaviour, but it runs into the branch cap, spends compute hours, and depends on Neon being reachable for every test run. Neon branches stay available for PR preview deployments only.
- **Containerizing the frontend too**: adds work with no benefit while Vercel hosts it.

## Consequences

- Prisma migrations run as a separate step before the new image starts, never on container boot. Render's pre-deploy command may need a paid plan (check before relying on it); on the free plan, run `prisma migrate deploy` from the GitHub Actions deploy job against Neon's direct connection string.
- Sandboxing factory agents in containers is out of scope here and stays with factory v2.
