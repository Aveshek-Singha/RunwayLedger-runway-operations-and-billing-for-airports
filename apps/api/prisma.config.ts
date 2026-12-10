import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// Local dev: pick up the repo-root .env. Hosts and CI set real environment variables instead.
if (existsSync("../../.env")) process.loadEnvFile("../../.env");

// Prisma CLI config. Migrations use the DIRECT connection string (Neon's pooled one breaks them).
// `prisma generate` doesn't need a database, so the URL may be empty at build time.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.DIRECT_DATABASE_URL ?? "" },
});
