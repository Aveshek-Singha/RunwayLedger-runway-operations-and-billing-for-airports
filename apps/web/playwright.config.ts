import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";

// Browser tests are opt-in and require the dedicated, seeded fixture described in the baseline guide.
const localEnv = resolve(__dirname, "../../.env");
if (existsSync(localEnv)) process.loadEnvFile(localEnv);

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  reporter: "list",
  use: {
    baseURL: process.env.BROWSER_BASE_URL ?? "http://localhost:3012",
    browserName: "chromium",
    actionTimeout: 20_000,
    trace: "off",
    video: "off",
    screenshot: "off",
  },
});
