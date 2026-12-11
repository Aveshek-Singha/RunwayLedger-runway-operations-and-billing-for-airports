import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { z } from "zod";
import { AppModule } from "../app.module";
import { loadEnv } from "../config/env";
import { loadDotenvForLocalDev } from "../config/load-dotenv";
import { seedDemo } from "../demo/seed-demo";

async function main() {
  loadDotenvForLocalDev();
  const env = loadEnv();
  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) {
    throw new Error("Configure Upstash Redis before provisioning the public demo.");
  }
  const password = z.string().min(12).max(128).safeParse(process.env.DEMO_PASSWORD);
  if (!password.success) throw new Error("Set DEMO_PASSWORD to a dedicated demo password of 12–128 characters.");

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error"] });
  try {
    await seedDemo(app, password.data);
    console.log("DAC and CXB demo data are ready.");
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
