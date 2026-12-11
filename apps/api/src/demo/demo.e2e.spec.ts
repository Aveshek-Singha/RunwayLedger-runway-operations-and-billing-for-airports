import { createServer } from "node:http";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { bootApp, ORIGIN, signIn } from "../test/http";
import { seedDemo } from "./seed-demo";

describe.skipIf(!process.env.DATABASE_URL)("Public demo", () => {
  let app: INestApplication;

  beforeAll(async () => { app = await bootApp(); });
  afterAll(async () => { await app?.close(); });

  it("lists only provisioned demo Airports and their roles without requiring sign-in", async () => {
    await request(app.getHttpServer()).get("/demo").expect("Cache-Control", "no-store").expect(200, { airports: [] });
  });

  it("limits sign-in and demo traffic through Redis while keeping deployment probes available", async () => {
    const counts = new Map<string, number>();
    const redis = createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const [, , , key] = JSON.parse(Buffer.concat(chunks).toString());
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ result: [count, 60] }));
    });
    await new Promise<void>((resolve) => redis.listen(0, "127.0.0.1", resolve));
    const address = redis.address();
    if (!address || typeof address === "string") throw new Error("Expected a Redis test server port");
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", `http://127.0.0.1:${address.port}`);
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fake-redis-test-token");
    let limited: INestApplication | undefined;
    try {
      limited = await bootApp();
      const http = request(limited.getHttpServer());
      const signIn = () => http.post("/api/auth/sign-in/email").set("Origin", ORIGIN)
        .send({ email: "missing@demo.example", password: "fake-test-password" });
      for (let i = 0; i < 10; i++) await signIn().expect(401);
      await signIn().expect(429).expect("Retry-After", "60");
      for (let i = 0; i < 30; i++) await http.get("/demo").expect(200);
      await http.get("/demo").expect(429).expect("Retry-After", "60");
      await http.get("/health").expect(200);
      await http.get("/health/ready").expect(200);
    } finally {
      vi.unstubAllEnvs();
      await limited?.close();
      await new Promise<void>((resolve) => redis.close(() => resolve()));
    }
  });

  it("seeds both Airports twice and exposes all nine reports with fixed figures", async () => {
    const password = "fake-demo-fixture-password";
    await seedDemo(app, password);
    await seedDemo(app, password);
    const { body } = await request(app.getHttpServer()).get("/demo").expect(200);
    expect(body.airports.map(({ iataCode }: { iataCode: string }) => iataCode)).toEqual(["DAC", "CXB"]);
    for (const airport of body.airports) {
      expect(airport.roles.map(({ role }: { role: string }) => role)).toEqual(["airport_admin", "atc", "finance", "management"]);
      let management;
      let airportId;
      for (const { email, role } of airport.roles) {
        const user = await signIn(app, email, password);
        const { body: active } = await user.get("/api/auth/organization/get-full-organization").expect(200);
        expect(active.iataCode).toBe(airport.iataCode);
        const { body: membership } = await user.get("/api/auth/organization/get-active-member-role").expect(200);
        expect(membership.role).toBe(role);
        if (role === "management") { management = user; airportId = active.id; }
      }
      if (!management || !airportId) throw new Error("Missing Management fixture");
      const reports = `/airports/${airportId}/reports`;
      for (const [kind, expected] of [
        ["live-queue", 1], ["holding", 1], ["movements", 2], ["clearances", 2], ["peak-traffic", 2],
      ] as const) {
        const { body: report } = await management.get(`${reports}/${kind}`).expect(200);
        const rows = report.tables[0].rows;
        if (kind === "holding") expect(rows).toEqual([[1, 5]]);
        else if (kind === "peak-traffic") expect(rows.reduce((sum: number, row: [string, number]) => sum + row[1], 0)).toBe(expected);
        else expect(rows).toHaveLength(expected);
      }
      for (const [kind, expected] of [
        ["daily-revenue?from=2026-11-16", ["2026-11-16", 172.5, 10, 162.5]],
        ["date-range-revenue", [172.5, 10, 162.5]],
        ["operator-revenue", ["Demo Domestic", 115, 0, 115]],
      ] as const) {
        const { body: report } = await management.get(`${reports}/revenue/${kind}`).expect(200);
        expect(report.tables[0].rows[0]).toEqual(expected);
      }
      const { body: billing } = await management.get(`${reports}/revenue/aircraft-billing`).expect(200);
      expect(billing.tables[0].rows).toHaveLength(2);
      expect(billing.tables.find(({ title }: { title: string }) => title === "Payments").rows[0].at(-1)).toBe(25);
    }
  });
});
