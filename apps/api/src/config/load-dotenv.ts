import { existsSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Local dev only: load the repo-root .env into process.env if it exists.
 * In production (Render) and CI the host sets real environment variables and no .env file is present.
 */
export function loadDotenvForLocalDev(): void {
  const file = resolve(__dirname, "../../../../.env");
  if (process.env.NODE_ENV !== "production" && existsSync(file)) {
    process.loadEnvFile(file);
  }
}
