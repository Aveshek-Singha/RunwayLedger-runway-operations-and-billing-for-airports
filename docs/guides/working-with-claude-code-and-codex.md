# Working on RunwayLedger with Claude Code and Codex at the same time

Each agent gets its own copy of the repo (a git worktree), its own branch per ticket, its own database and its own ports. You review and merge every pull request. The rules the agents follow are in `docs/agents/parallel-work.md`; `AGENTS.md` points both agents to them (Codex reads `AGENTS.md` directly, Claude Code through `CLAUDE.md`).

## Setup at a glance

| Folder | Who | Database | API / web |
|---|---|---|---|
| `H:\@AeroOps` | You: review, merge, run main | `runwayledger` | 4000 / 3000 |
| `H:\RunwayLedger-claude` | Claude Code | `runwayledger_claude` | 4001 / 3001 |
| `H:\RunwayLedger-codex` | Codex | `runwayledger_codex` | 4002 / 3002 |

- Skills: Claude Code reads `.claude/skills`, Codex reads `.agents/skills`; both hold the same 40 mattpocock skills.
- Claim labels on GitHub: `agent:claude-code` and `agent:codex`.
- One Docker Compose stack serves all three folders; the two agent databases already exist in it.

## One-time setup

### 1. Commit and push main

Both worktrees are made from a commit, and agents branch from `origin/main`, so the scaffold must be on GitHub first. Run in `H:\@AeroOps` (or ask Claude Code to do it):

```powershell
git add -A
```

```powershell
git commit -m "Scaffold RunwayLedger monorepo, docs and agent setup"
```

```powershell
git push -u origin main
```

### 2. Create the two worktrees

```powershell
git -C "H:\@AeroOps" worktree add --detach "H:\RunwayLedger-claude" origin/main
```

```powershell
git -C "H:\@AeroOps" worktree add --detach "H:\RunwayLedger-codex" origin/main
```

### 3. Give each worktree its own settings and packages

In `H:\RunwayLedger-claude`, copy `.env.example` to `.env` and change these lines:

```
PORT=4001
DATABASE_URL=postgresql://runwayledger:runwayledger@localhost:5432/runwayledger_claude
DIRECT_DATABASE_URL=postgresql://runwayledger:runwayledger@localhost:5432/runwayledger_claude
WEB_ORIGIN=http://localhost:3001
```

Create `apps\web\.env.local` there with:

```
NEXT_PUBLIC_API_URL=http://localhost:4001
```

Do the same in `H:\RunwayLedger-codex` with `4002`, `3002` and `runwayledger_codex`. Then run `pnpm install` in each folder.

## Daily loop

1. **Start the database** once, from any folder:

   ```powershell
   pnpm db:up
   ```

2. **Open Claude Code** on `H:\RunwayLedger-claude`: in the desktop app, start a new session and pick that folder (leave its own worktree option off; the folder already is one).

3. **Open Codex** on `H:\RunwayLedger-codex`: in the Codex app pick that folder, or run `codex` in a terminal there.

4. **Give each one a ticket.** First round: Claude Code takes #2 (sign-in and Airports, design-heavy), Codex takes #7 (pricing engine, a pure module with exact rules). Both can start now and touch different code. Prompt each with:

   > Read AGENTS.md and docs/agents/parallel-work.md, then implement ticket #2 using the implement skill. Claim it first, work on a ticket branch, run typecheck, test and build, and open a pull request. Don't merge.

   (Use #7 for Codex.) Later tickets: say "take the next frontier ticket" and the agent picks one nobody has claimed.

5. **Review and merge** each pull request on GitHub once CI is green. The agents never merge.

6. **Update your own copy** after a merge:

   ```powershell
   git -C "H:\@AeroOps" pull
   ```

   Agents start each new ticket from a fresh branch off `origin/main`, so they pick up the merge on their own.

## Avoiding clashes

- Give the two agents tickets that touch different areas. The frontier list in `docs/agents/parallel-work.md` shows what's free; good parallel pairs come from different branches of the dependency graph (for example #4 and #3 after #2 merges, or #11 and #12 after #10).
- If both pull requests touch `pnpm-lock.yaml` or add Prisma migrations, merge one, then tell the other agent to rebase on main; it follows the rules for those files.
- Never run two agents in the same folder.

## Removing a worktree

When you stop using one (it must have no uncommitted work):

```powershell
git -C "H:\@AeroOps" worktree remove "H:\RunwayLedger-codex"
```
