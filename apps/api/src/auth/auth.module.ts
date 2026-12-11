import { Global, Module } from "@nestjs/common";
import { AuthModule as BetterAuthModule } from "@thallesp/nestjs-better-auth";
import { loadEnv } from "../config/env";
import { demoRateLimiter } from "../demo/demo-rate-limit";
import { PrismaService } from "../prisma/prisma.service";
import { createAuth } from "./auth";

/**
 * Our wrapper around the community Better Auth integration (ADR-0002), pinned in package.json.
 * The rest of the API imports auth pieces from "../auth" only, so the integration can be swapped.
 *
 * It mounts Better Auth at /api/auth and registers a global guard: every route needs a signed-in
 * user unless it is marked @AllowAnonymous().
 */
@Global()
@Module({
  imports: [
    BetterAuthModule.forRootAsync({
      inject: [PrismaService],
      useFactory: (prisma: PrismaService) => {
        const env = loadEnv();
        return { auth: createAuth(prisma, env), middleware: demoRateLimiter(env).signIn };
      },
    }),
  ],
  exports: [BetterAuthModule],
})
export class AuthModule {}
