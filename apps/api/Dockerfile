# syntax=docker/dockerfile:1
# RunwayLedger API image (NestJS + pg-boss in one process). Build from the repo root:
#   docker build -f apps/api/Dockerfile -t runwayledger-api .
# Migrations are NOT run here: run `pnpm --filter @runwayledger/api db:migrate` as a separate deploy step (ADR-0001).

ARG NODE_VERSION=24
ARG PNPM_VERSION=12.28.0

FROM node:${NODE_VERSION}-slim AS runtime-base
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*

FROM runtime-base AS base
ARG PNPM_VERSION
RUN npm install -g pnpm@${PNPM_VERSION}
WORKDIR /repo

# Keep only the API and the workspace packages it depends on.
FROM base AS pruner
COPY . .
RUN pnpm dlx turbo@2.11.14 prune @runwayledger/api --docker

# Full install (dev deps included) to generate the Prisma client and compile.
FROM base AS builder
COPY --from=pruner /repo/out/json/ .
RUN pnpm install --frozen-lockfile
COPY --from=pruner /repo/out/full/ .
# turbo prune keeps workspace packages only; root config files the build reads must be copied in.
COPY tsconfig.base.json ./
# "...": build the API's workspace dependencies (e.g. @runwayledger/contracts) first.
RUN pnpm --filter "@runwayledger/api..." build

# Production dependencies only.
FROM base AS prod-deps
COPY --from=pruner /repo/out/json/ .
RUN pnpm install --frozen-lockfile --prod

FROM runtime-base AS runner
ENV NODE_ENV=production \
    PORT=4000
WORKDIR /app
COPY --from=prod-deps --chown=node:node /repo/ ./
COPY --from=builder --chown=node:node /repo/apps/api/dist ./apps/api/dist
COPY --from=builder --chown=node:node /repo/apps/api/prisma.config.ts ./apps/api/prisma.config.ts
COPY --from=builder --chown=node:node /repo/apps/api/prisma ./apps/api/prisma
COPY --from=builder --chown=node:node /repo/packages/contracts/dist ./packages/contracts/dist
USER node
WORKDIR /app/apps/api
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/health/ready').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "dist/main.js"]
