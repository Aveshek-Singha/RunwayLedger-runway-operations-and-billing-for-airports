import "reflect-metadata";
import { randomInt, randomUUID } from "node:crypto";
import type { INestApplication, Type } from "@nestjs/common";
import { Test, type TestingModuleBuilder } from "@nestjs/testing";
import type { Airport, AirportMember, CreateAirportInput } from "@runwayledger/contracts";
import request from "supertest";
import { expect } from "vitest";
import { AppModule } from "../app.module";
import { type Auth, AuthService } from "../auth";
import { createSuperAdmin } from "../auth/super-admin";

/** Boots the real API module, configured as main.ts configures it, for HTTP tests. */
export async function bootApp(
  controllers: Type[] = [],
  configure?: (builder: TestingModuleBuilder) => void,
): Promise<INestApplication> {
  const builder = Test.createTestingModule({ imports: [AppModule], controllers });
  configure?.(builder);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication({ bodyParser: false });
  await app.init();
  return app;
}

/** Better Auth refuses cookie-carrying requests from origins it does not trust. */
export const ORIGIN = process.env.WEB_ORIGIN ?? "http://localhost:3000";

export type Agent = ReturnType<typeof request.agent>;

/** Something unique per test, so test files never collide in a shared database. */
export function unique(): string {
  return randomUUID().slice(0, 8);
}

export function testEmail(label: string): string {
  return `${label}-${unique()}@test.runwayledger.local`;
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const letters = (n: number) => Array.from({ length: n }, () => LETTERS[randomInt(26)]).join("");

export function airportInput(overrides: Partial<CreateAirportInput> = {}): CreateAirportInput {
  return {
    name: `Test Airport ${unique()}`,
    icaoCode: letters(4),
    iataCode: letters(3),
    timezone: "Asia/Dhaka",
    baseCurrency: "BDT",
    vatRateBasisPoints: 1500,
    ...overrides,
  };
}

export const PASSWORD = "correct-horse-battery";

/** Signs in over HTTP and returns an agent that carries the session cookie. */
export async function signIn(app: INestApplication, email: string, password = PASSWORD): Promise<Agent> {
  const agent = request.agent(app.getHttpServer());
  await agent
    .post("/api/auth/sign-in/email")
    .set("Origin", ORIGIN)
    .send({ email, password })
    .expect(200);
  return agent;
}

/** A Super Admin exists before anything else (created by the create-super-admin script). */
export async function signInAsNewSuperAdmin(app: INestApplication): Promise<Agent> {
  const email = testEmail("super");
  await createSuperAdmin(app.get<AuthService<Auth>>(AuthService).instance, { name: "Super Admin", email, password: PASSWORD });
  return signIn(app, email);
}

export async function createAirport(superAdmin: Agent, overrides: Partial<CreateAirportInput> = {}) {
  const res = await superAdmin.post("/airports").set("Origin", ORIGIN).send(airportInput(overrides));
  expect(res.status).toBe(201);
  return res.body as Airport;
}

/** Super Admin adds an Airport Admin (a new user, or an existing one by email). */
export async function addAirportAdmin(superAdmin: Agent, airportId: string, email: string, password = PASSWORD) {
  const res = await superAdmin
    .post(`/airports/${airportId}/admins`)
    .set("Origin", ORIGIN)
    .send({ name: `Admin ${email}`, email, password });
  expect(res.status).toBe(201);
  return res.body as AirportMember;
}
