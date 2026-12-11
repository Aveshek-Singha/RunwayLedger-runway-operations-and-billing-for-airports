import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.url(),
  DIRECT_DATABASE_URL: z.url(),
  WEB_ORIGIN: z.url(),
  /** Signs Better Auth session cookies. At least 32 random characters; generate with `openssl rand -base64 32`. */
  BETTER_AUTH_SECRET: z.string().min(32),
  /** The API's public URL, e.g. https://api.<domain>. Optional locally, where the request's host is used. */
  BETTER_AUTH_URL: z.url().optional(),
  /** Parent domain the web app and API share (ADR-0003), e.g. .example.com. Unset locally. */
  AUTH_COOKIE_DOMAIN: z.string().min(1).optional(),
  UPSTASH_REDIS_REST_URL: z.url({ protocol: /^https?$/ }).optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
  TRUSTED_PROXY_HOPS: z.coerce.number().int().nonnegative().default(0),
}).refine((env) => Boolean(env.UPSTASH_REDIS_REST_URL) === Boolean(env.UPSTASH_REDIS_REST_TOKEN), {
  message: "Set both UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.",
  path: ["UPSTASH_REDIS_REST_URL"],
});

export type Env = z.infer<typeof envSchema>;

/** Parses the environment once at startup; throws naming every missing or invalid variable. */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment variables:\n${problems}`);
  }
  return result.data;
}
