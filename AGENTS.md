## Commands

pnpm + Turborepo monorepo: `apps/api` (NestJS + Prisma), `apps/web` (Next.js). Node 24 in Docker and CI.

- `pnpm db:up` / `pnpm db:down`: local Postgres 16, Redis and the Upstash REST emulator (Docker Compose).
- `pnpm dev`: API on `PORT` (default 4000) and web on :3000. Copy `.env.example` to `.env` first.
- `pnpm typecheck`, `pnpm test`, `pnpm build`: all workspaces. API tests read the repo-root `.env`; tests that need a database skip only when no `DATABASE_URL` is set anywhere. CI always sets it.
- `pnpm --filter @runwayledger/api db:migrate`: apply Prisma migrations. Never run on container start (ADR-0001).
- `docker compose --profile full up --build`: run the API from its production image.

## Working in parallel

Claude Code and Codex work on this repo at the same time. Before starting any ticket, read `docs/agents/parallel-work.md`. In short: work only in your own worktree folder, with your own database and ports; claim a ticket with your `agent:claude-code` or `agent:codex` label before coding; one ticket per branch and pull request; never commit to or push `main`; never merge. Commit messages and pull request text never name an agent or AI tool. Claude Code never pushes or opens pull requests: it hands the person the commands to run.

## Agent skills

### Issue tracker

Issues are tracked in this repo's GitHub Issues, using the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Uses the five default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
