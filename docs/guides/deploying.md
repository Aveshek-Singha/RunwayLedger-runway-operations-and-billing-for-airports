# Deploy RunwayLedger

The MVP uses Vercel for Next.js, Render for the Dockerized NestJS API and pg-boss worker, Neon for Postgres, and Upstash for Redis. These instructions follow [ADR-0001](../adr/0001-containerized-api-and-postgres-in-ci.md) and [ADR-0003](../adr/0003-hosting-on-one-parent-domain-secrets-in-host-env.md). Start with the free demo path below. The Render Blueprint is the paid path for automatic pre-deploy migrations.

## 1. Create the accounts and choose the domain

1. Create accounts with [Neon](https://console.neon.tech/), [Upstash](https://console.upstash.com/), [Render](https://dashboard.render.com/), and [Vercel](https://vercel.com/signup). Connect Render and Vercel to the repository when configuring their projects.
2. Register one parent domain. Reserve the `app` subdomain for Vercel and the `api` subdomain for Render. Add each custom domain in its host dashboard and copy the DNS records the dashboard gives you to your DNS provider. Verify both hosts serve HTTPS. Shared-site cookies and the authenticated WebSocket depend on this setup. [Vercel custom domains](https://vercel.com/docs/domains/working-with-domains/add-a-domain) · [Render custom domains](https://render.com/docs/custom-domains)
3. Create a Neon Postgres project and an Upstash Redis database in or near Singapore. Use Neon's Connect dialog for the pooled and direct URLs for the same database and owner role. Keep Neon's TLS options. The first migration creates the application tenant role and grants membership to the migration user, so the API must connect as a role with that membership. Get the writable REST token and REST URL from Upstash. [Neon connection guide](https://neon.com/docs/guides/prisma) · [Upstash REST credentials](https://upstash.com/docs/redis/features/restapi)

## 2. Prepare the environment

Set these through host dashboards or a private one-off terminal session. Keep real credentials out of the repository, command history, and deployment logs. The Render Blueprint prompts for environment settings and contains no values.

| Where | Variable names | What to provide |
|---|---|---|
| Render API | `NODE_ENV`, `PORT` | Keep the Docker image's production environment and use the port configured for the Render web service. |
| Render API | `DATABASE_URL` | Neon pooled connection for API transactions. |
| Render API and paid pre-deploy task | `DIRECT_DATABASE_URL` | Neon direct connection for Prisma migrations and the pg-boss worker. Use the same database as the pooled connection. |
| Render API | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Upstash REST connection with write access for sign-in and demo rate limits. |
| Render API | `BETTER_AUTH_SECRET` | Generate privately with the command below. Keep it stable between deployments. |
| Render API | `BETTER_AUTH_URL`, `WEB_ORIGIN`, `AUTH_COOKIE_DOMAIN` | The HTTPS API origin, the HTTPS web origin, and their shared parent cookie domain, respectively. Enter the origins without a path or trailing slash. Enter the cookie domain with a leading dot and without a scheme or port. |
| Render API | `TRUSTED_PROXY_HOPS` | Set only after verifying the trusted proxy path used to derive client IPs. |
| GitHub Actions production environment, free path | `DIRECT_DATABASE_URL` | Add the Neon direct connection as an environment secret for the manual migration workflow. |
| Super Admin bootstrap session only | `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD`, `SUPER_ADMIN_NAME` | Your initial administrator credentials and optional display name. |
| Demo seed session only | `DEMO_PASSWORD` | A dedicated sample password of 12–128 characters. |
| Vercel production environment | `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_DEMO_PASSWORD` | The HTTPS API origin and the same dedicated sample password used to seed the demo. Both values are exposed to the browser. |

Generate `BETTER_AUTH_SECRET` in a private terminal and copy the output into Render.

```sh
openssl rand -base64 32
```

The Blueprint lists the bootstrap and web variables because they are in `.env.example`. The running API does not use them. Supply bootstrap credentials only to the one-off commands, and set the public web variables on Vercel. Add or change host settings in the dashboard if you already created the service. [Render environment settings](https://render.com/docs/blueprint-spec#setting-environment-variables) · [Better Auth security options](https://better-auth.com/docs/reference/security)

## 3. Run the first migration and deploy the API

Use one migration path per release. Wait for a successful migration before starting the new API revision.

- **Free Render demo.** On GitHub, create the `production` environment and set its `DIRECT_DATABASE_URL` secret. After this workflow is on `main`, run **Migrate production database** from **Actions** with `main` selected. Once it succeeds, create a Render Docker web service from the repository with Singapore as the region. Use the repo root as the Docker context, `apps/api/Dockerfile` as the Dockerfile, and `/health/ready` as the health check. Leave the Docker start command at the image default. Disable automatic deploys so you can run the same migration workflow before manually deploying each later revision. Run the first migration before creating the service because creation can start the first deploy. [GitHub environment secrets](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) · [Render Docker service settings](https://render.com/docs/docker)
- **Paid Render Blueprint.** Create a Blueprint from `main` using the root `render.yaml`, supply the API environment settings, and deploy. Render builds the same Dockerfile and runs the Prisma pre-deploy command in a separate instance. Check the Render deploy log for a successful migration before the readiness check. The configured pre-deploy command requires paid Render compute. [Render pre-deploy commands](https://render.com/docs/deploys#pre-deploy-command)

The one-off migration command is shown below for a maintainer running it from the repo root with the direct URL already in that process's environment. API startup only runs the application.

```sh
pnpm --filter @runwayledger/api db:migrate
```

## 4. Bootstrap the Super Admin and demo

Use a private terminal on the release checkout with the Render API variables loaded in that process. Add the bootstrap variables for the first command and the sample password for the second. Check that the connection variables point to the intended hosted database before running either command.

```sh
pnpm install --frozen-lockfile
pnpm --filter @runwayledger/contracts build
pnpm --filter @runwayledger/api create-super-admin
pnpm --filter @runwayledger/api db:seed
```

The seed provisions DAC and CXB with sample roles and operational and billing data. Use only sample data in the public demo. Keep the Super Admin password separate from the demo password and close the bootstrap terminal when finished.

## 5. Deploy the web app

1. Import the repository into Vercel and set **Root Directory** to `apps/web`. Ensure source files outside that directory are included in the build so the workspace packages resolve.
2. Set the two Vercel environment variables from the table before building. The committed `apps/web/vercel.json` builds the contracts and then the Next.js app. Keep Vercel's detected Next.js preset and install settings.
3. Deploy the same release revision. Complete the web custom domain setup and open the app at that HTTPS origin. Redeploy the web app when changing either public build variable. [Vercel monorepo setup](https://vercel.com/docs/monorepos) · [Vercel environment variables](https://vercel.com/docs/environment-variables)

## 6. Smoke test the release

1. Request `/health/ready` on the API origin. Expect HTTP 200 with an OK database status. On a sleeping Free instance, open the web sign-in page and confirm it shows **Waking up the demo…** while the health request is pending, then shows **API is up**. [Render Free instance behavior](https://render.com/docs/free)
2. Sign in as the Super Admin and confirm the Airport administration page opens. Sign out and use the demo buttons to sign in to both DAC and CXB. Confirm the session survives a refresh on the app origin.
3. In a demo Airport, use ATC to record a landing while a Management tab watches the live board. Check that the board updates without reloading. As Finance, verify that the Movement's Invoice becomes a draft once pricing finishes. After a restart, verify that an Invoice queued before shutdown finishes pricing without a second landing.
4. Issue a demo Invoice, record a partial Payment, and check the balance after a partial Credit Note. Verify the PDFs and compare a revenue export with the report on screen. Confirm both Airports have data for the operations and revenue reports.
