# Working in parallel: Claude Code and Codex

Two agents work on this repo at the same time, each on its own ticket, in its own folder, on its own branch. The person merges. These rules keep them from colliding.

## Who works where

| Agent | Folder (git worktree) | Database (in that folder's `.env`) | API / web ports |
|---|---|---|---|
| Person (review, merge, main) | `H:\@AeroOps` | `runwayledger` | 4000 / 3000 |
| Claude Code | `H:\RunwayLedger-claude` | `runwayledger_claude` | 4001 / 3001 |
| Codex | `H:\RunwayLedger-codex` | `runwayledger_codex` | 4002 / 3002 |

- Work only in your own folder. Never edit files in another agent's folder or in `H:\@AeroOps`.
- All three folders share one Docker Compose stack (one Postgres container, separate databases). `pnpm db:up` from any folder starts the same stack.
- Each folder has its own `.env` and `node_modules`. Never commit `.env`.
- Your `.env` sets `DATABASE_URL` and `DIRECT_DATABASE_URL` to your database, `PORT` to your API port and `WEB_ORIGIN` to your web URL. The web app reads its own `apps/web/.env.local`, which sets `NEXT_PUBLIC_API_URL` to your API URL.
- Run the web app on your port with `pnpm --filter @runwayledger/web dev --port <your web port>`.
- Apply migrations to your own database only: `pnpm --filter @runwayledger/api db:migrate` from your folder.

## Picking and claiming a ticket

1. List the frontier: open tickets labelled `ready-for-agent` with no open blocker and no `agent:*` label:

   ```
   gh api --paginate repos/{owner}/{repo}/issues/1/sub_issues --jq '.[] | select(.state == "open" and .issue_dependencies_summary.blocked_by == 0 and ([.labels[].name] | any(startswith("agent:")) | not)) | "#\(.number) \(.title)"'
   ```

2. Take the first one unless the person named a ticket. Claim it straight away, before writing any code:

   ```
   gh issue edit <n> --add-label agent:claude-code     # or agent:codex
   gh issue comment <n> --body "Claimed on branch feature/<short-name>."
   ```

3. If the ticket already carries the other agent's label, leave it and pick another. Both agents share one GitHub account, so the label is the claim, not the assignee.

## Branch, build, hand over

- Name the branch for what it delivers, readable on its own in production history: `feature/<short-kebab-name>` for new behaviour (`feature/pricing-engine`, `feature/runway-configuration`), `fix/<short-kebab-name>` for a fix. Never put an agent or tool name in a branch name; the issue number goes in the pull request ("Closes #<n>"), not the branch.
- Start from the latest main: `git fetch origin` then `git switch -c feature/<short-kebab-name> origin/main`.
- One ticket per branch, one branch per pull request. Don't mix tickets.
- Never commit to `main` and never push `main`. All work goes on a feature or fix branch.
- Before handing over: `git fetch origin`, `git rebase origin/main`, `pnpm install`, then `pnpm typecheck`, `pnpm test` and `pnpm build` must all pass with your database running.
- Commit messages and pull request text describe the change only. Never name an agent or AI tool (Claude, Claude Code, Codex): no `Co-Authored-By` trailers for them, no "Generated with" lines.
- Never merge a pull request, and never mark one ready or approve it: merging is the person's job.

### Handing over: Claude Code

Claude Code never pushes and never opens, edits or merges pull requests. (`.claude/settings.json` blocks these commands.) When the branch is ready, it:

1. Commits on the branch and leaves the worktree clean.
2. Writes the pull request body (use the `pr` skill, `Closes #<n>`) to `.git/PR_BODY.md` in its worktree, which git never commits.
3. Ends with the exact commands for the person to run, for example:

   ```
   git -C "H:\RunwayLedger-claude" push -u origin feature/<short-name>
   gh pr create --repo Aveshek-Singha/RunwayLedger-runway-operations-and-billing-for-airports --head feature/<short-name> --base main --title "<title>" --body-file "H:\RunwayLedger-claude\.git\PR_BODY.md"
   ```

   For a branch that already has a pull request, `git push --force-with-lease` instead of `-u`, and `gh pr edit <number> --body-file ...` if the body changed.

### Handing over: Codex

Codex pushes its branch and opens the pull request with `Closes #<n>` in the body (use the `pr` skill). It never merges it.
- After a pull request is merged, the ticket closes on its own; switch back to a fresh branch from `origin/main` for the next one.

## Files both agents touch

- **`pnpm-lock.yaml`**: never resolve its conflicts by hand. Take main's version (during a rebase that is `git checkout --ours pnpm-lock.yaml`, because "ours" is the branch being rebased onto) and run `pnpm install` to regenerate it.
- **Prisma migrations**: create your migration only after rebasing on the latest main. If main gains a new migration after yours, delete your migration folder, rebase, and generate it again so the order stays linear.
- **Shared building blocks** (auth module, role guard, audit log, pricing engine's rule types): the ticket that introduces one owns it. Another ticket may use it but not reshape it; if it must change, say so in the pull request.
- **`GLOSSARY.md` and `docs/adr/`**: add to them, don't rewrite another agent's entries.

## When to stop and ask the person

- The ticket's acceptance criteria conflict with `GLOSSARY.md` or an ADR.
- You need to change a shared building block another open ticket depends on.
- A rebase conflict touches code from a ticket you didn't write.
