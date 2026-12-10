import { loadDotenvForLocalDev } from "./config/load-dotenv";

// Tests read the same repo-root .env as `pnpm dev`, so each worktree's tests hit that worktree's own
// database (DATABASE_URL). CI has no .env and sets the variables directly.
loadDotenvForLocalDev();
