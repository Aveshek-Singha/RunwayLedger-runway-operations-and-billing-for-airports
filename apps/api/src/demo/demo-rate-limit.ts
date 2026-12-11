import { createHash } from "node:crypto";
import type { Env } from "../config/env";

type Request = { ip?: string; socket: { remoteAddress?: string }; method: string; originalUrl: string };
type Response = { setHeader(name: string, value: string): void; status(code: number): Response; json(body: object): void };

const incrementWindow = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], 60) end
return {count, redis.call('TTL', KEYS[1])}
`;

export function demoRateLimiter(env: Env) {
  const url = env.UPSTASH_REDIS_REST_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN;
  const namespace = createHash("sha256").update(env.BETTER_AUTH_SECRET).digest("hex").slice(0, 24);

  async function allow(bucket: string, maximum: number, req: Request, res: Response) {
    if (!url || !token || env.NODE_ENV === "test") return true;
    const client = createHash("sha256").update(req.ip ?? req.socket.remoteAddress ?? "unknown").digest("hex");
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(["EVAL", incrementWindow, "1", `runwayledger:${namespace}:${bucket}:${client}`]),
        signal: AbortSignal.timeout(2_000),
      });
      if (!response.ok) throw new Error("Redis rejected the rate-limit request");
      const { result } = await response.json() as { result?: unknown };
      if (!Array.isArray(result) || !Number.isSafeInteger(result[0]) || !Number.isSafeInteger(result[1])) {
        throw new Error("Redis returned an invalid rate-limit result");
      }
      if (result[0] <= maximum) return true;
      res.setHeader("Retry-After", String(Math.max(1, result[1])));
      res.status(429).json({ message: "Too many requests. Try again shortly." });
    } catch {
      res.status(503).json({ message: "Rate limiting is temporarily unavailable." });
    }
    return false;
  }

  return {
    async signIn(req: Request, res: Response, next: () => void) {
      const path = req.originalUrl.split("?")[0]?.toLowerCase().replace(/\/+$/, "");
      if (req.method !== "POST" || path !== "/api/auth/sign-in/email" || await allow("sign-in", 10, req, res)) next();
    },
    demo: (req: Request, res: Response) => allow("demo", 30, req, res),
  };
}
