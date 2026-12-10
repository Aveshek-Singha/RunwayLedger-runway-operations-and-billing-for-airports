import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { type Auth, AuthService } from "../auth";
import { createSuperAdmin } from "../auth/super-admin";
import { loadDotenvForLocalDev } from "../config/load-dotenv";

/**
 * Creates the first Super Admin, who then creates Airports.
 *   SUPER_ADMIN_EMAIL=... SUPER_ADMIN_PASSWORD=... pnpm --filter @runwayledger/api create-super-admin
 */
async function main(): Promise<void> {
  loadDotenvForLocalDev();
  const email = process.env.SUPER_ADMIN_EMAIL;
  const password = process.env.SUPER_ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error("Set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD (at least 8 characters).");
  }
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error"] });
  try {
    const user = await createSuperAdmin(app.get<AuthService<Auth>>(AuthService).instance, {
      name: process.env.SUPER_ADMIN_NAME ?? "Super Admin",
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
