import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { z } from "zod";
import { AppModule } from "../app.module";
import { type Auth, AuthService } from "../auth";
import { createSuperAdmin } from "../auth/super-admin";
import { loadDotenvForLocalDev } from "../config/load-dotenv";

/**
 * Creates the first Super Admin, who then creates Airports.
 *   SUPER_ADMIN_EMAIL=... SUPER_ADMIN_PASSWORD=... pnpm --filter @runwayledger/api create-super-admin
 */
const scriptEnvSchema = z.object({
  SUPER_ADMIN_EMAIL: z.email(),
  SUPER_ADMIN_PASSWORD: z.string().min(8).max(128),
  SUPER_ADMIN_NAME: z.string().min(1).default("Super Admin"),
});

async function main(): Promise<void> {
  loadDotenvForLocalDev();
  const parsed = scriptEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `  ${issue.path.join(".")}: ${issue.message}`).join("\n");
    throw new Error(`Invalid environment variables:\n${problems}`);
  }
  const { SUPER_ADMIN_EMAIL: email, SUPER_ADMIN_PASSWORD: password, SUPER_ADMIN_NAME: name } = parsed.data;
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error"] });
  try {
    const user = await createSuperAdmin(app.get<AuthService<Auth>>(AuthService).instance, {
      name,
      email,
      password,
    });
    console.log(`Created Super Admin ${user.email}`);
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
