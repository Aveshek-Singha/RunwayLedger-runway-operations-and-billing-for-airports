import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bootApp } from "../test/http";

// Needs a real Postgres: `pnpm db:up` locally; CI provides a service container.
describe.skipIf(!process.env.DATABASE_URL)("health endpoints", () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await bootApp();
  });

  afterAll(async () => {
    await app?.close();
  });

  it("GET /health reports the process is up", async () => {
    await request(app.getHttpServer()).get("/health").expect(200, { status: "ok" });
  });

  it("GET /health/ready reaches the database", async () => {
    const res = await request(app.getHttpServer()).get("/health/ready").expect(200);
    expect(res.body).toEqual({ status: "ok", database: "ok" });
  });
});
