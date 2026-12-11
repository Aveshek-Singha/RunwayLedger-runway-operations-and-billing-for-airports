import "reflect-metadata";
import { createHash, randomUUID } from "node:crypto";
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

/**
 * An Airport code that cannot collide with another spec file's. The codes are only
 * three or four letters, and spec files run in parallel against one database, so
 * random codes collide often enough to fail a run at random.
 */
function uniqueCodes(): { icaoCode: string; iataCode: string } {
  // The whole identifier is hashed first, so the code draws on the hash's full
  // entropy rather than on a UUID prefix, which repeats far too often.
  const digest = createHash("sha256").update(randomUUID()).digest();
  // Each byte is folded into the 26-letter alphabet, so the code uses every letter
  // and not only the sixteen a hex digit maps to. A three-letter code has just
  // 17,576 combinations, which is few enough to collide across a test run, so the
  // IATA code takes a different slice of the hash than the ICAO code.
  const letters = (length: number, offset: number) =>
    Array.from({ length }, (_, index) => String.fromCharCode(65 + (digest[offset + index]! % 26))).join("");
  return { icaoCode: letters(4, 0), iataCode: letters(3, 8) };
}

export function airportInput(overrides: Partial<CreateAirportInput> = {}): CreateAirportInput {
  const codes = uniqueCodes();
  return {
    name: `Test Airport ${unique()}`,
    icaoCode: codes.icaoCode,
    iataCode: codes.iataCode,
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
  // A three-letter IATA code has only 17,576 combinations, and a test run creates
  // about thirty Airports, so a collision is likely enough to fail a run at random.
  // A conflict means the codes are taken, so the Airport is created again with a
  // fresh pair. A caller that names its own codes is not retried, because a conflict
  // there means the test meant to use those codes.
  const codesAreGiven = overrides.icaoCode !== undefined || overrides.iataCode !== undefined;
  for (let attempt = 0; attempt < 10; attempt++) {
    const res = await superAdmin.post("/airports").set("Origin", ORIGIN).send(airportInput(overrides));
    if (res.status === 201) return res.body as Airport;
    if (res.status !== 409 || codesAreGiven) expect(res.status).toBe(201);
  }
  throw new Error("Could not create an Airport with a free ICAO and IATA code");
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
