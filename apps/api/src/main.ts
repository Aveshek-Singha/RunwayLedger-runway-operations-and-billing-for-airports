import "reflect-metadata";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { loadEnv } from "./config/env";
import { loadDotenvForLocalDev } from "./config/load-dotenv";

async function bootstrap(): Promise<void> {
  loadDotenvForLocalDev();
  const env = loadEnv();
  // Better Auth reads raw request bodies; the Better Auth integration re-adds JSON parsing for every
  // other route.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  app.set("trust proxy", env.TRUSTED_PROXY_HOPS);
  app.enableCors({ origin: env.WEB_ORIGIN, credentials: true });
  app.enableShutdownHooks();
  await app.listen(env.PORT, "0.0.0.0");
}

void bootstrap();
