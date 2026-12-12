import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import type { Airport } from "@runwayledger/contracts";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addAirportAdmin,
  bootApp,
  createAirport,
  ORIGIN,
  signIn,
  signInAsNewSuperAdmin,
  testEmail,
  type Agent,
} from "../test/http";

const setActiveAirport = (agent: Agent, airportId: string) =>
  agent.post("/api/auth/organization/set-active").set("Origin", ORIGIN).send({ organizationId: airportId });

const invoiceId = randomUUID();
const creditNoteId = randomUUID();
const scopedDocuments = [
  "invoices",
  "invoices/balances",
  "movements",
  "reports/movements",
  "reports/revenue/daily-revenue",
  `invoices/${invoiceId}/pdf`,
  `invoices/${invoiceId}/credit-notes/${creditNoteId}/pdf`,
];

// Needs a real Postgres with migrations applied: `pnpm db:up` and `db:migrate` locally; CI does both.
describe.skipIf(!process.env.DATABASE_URL)("Signing in and working in one Airport", () => {
  let app: INestApplication;
  let superAdmin: Agent;
  let airportA: Airport;
  let airportB: Airport;
  let adminOfA: string;
  let adminOfB: string;
  let adminOfBoth: string;

  beforeAll(async () => {
    app = await bootApp();
    superAdmin = await signInAsNewSuperAdmin(app);
    airportA = await createAirport(superAdmin);
    airportB = await createAirport(superAdmin);
    adminOfA = testEmail("admin-a");
    adminOfB = testEmail("admin-b");
    adminOfBoth = testEmail("admin-both");
    await addAirportAdmin(superAdmin, airportA.id, adminOfA);
    await addAirportAdmin(superAdmin, airportB.id, adminOfB);
    await addAirportAdmin(superAdmin, airportA.id, adminOfBoth);
    await addAirportAdmin(superAdmin, airportB.id, adminOfBoth);
  });

  afterAll(async () => {
    await app?.close();
  });

  it("a user signs in already working in their Airport", async () => {
    const user = await signIn(app, adminOfA);

    const res = await user.get(`/airports/${airportA.id}`).expect(200);

    expect(res.body).toMatchObject({ id: airportA.id });
  });

  it("a wrong password does not sign in", async () => {
    await request(app.getHttpServer())
      .post("/api/auth/sign-in/email")
      .set("Origin", ORIGIN)
      .send({ email: adminOfA, password: "wrong-password" })
      .expect(401);
  });

  it("nobody can sign themselves up", async () => {
    const email = testEmail("walk-in");
    await request(app.getHttpServer())
      .post("/api/auth/sign-up/email")
      .set("Origin", ORIGIN)
      .send({ name: "Walk-in", email, password: "password-123" })
      .expect(400);
    await request(app.getHttpServer())
      .post("/api/auth/sign-in/email")
      .set("Origin", ORIGIN)
      .send({ email, password: "password-123" })
      .expect(401);
  });

  it("after signing out, the user's requests are refused", async () => {
    const user = await signIn(app, adminOfA);

    await user.post("/api/auth/sign-out").set("Origin", ORIGIN).send({}).expect(200);

    await user.get(`/airports/${airportA.id}`).expect(401);
  });

  it("a user of two Airports switches between them and sees only the active one", async () => {
    const user = await signIn(app, adminOfBoth);
    await user.get(`/airports/${airportA.id}`).expect(200);
    await user.get(`/airports/${airportB.id}`).expect(404);

    await setActiveAirport(user, airportB.id).expect(200);

    await user.get(`/airports/${airportB.id}`).expect(200);
    await user.get(`/airports/${airportA.id}`).expect(404);
  });

  it("a user of one Airport cannot select another", async () => {
    const user = await signIn(app, adminOfA);

    const res = await setActiveAirport(user, airportB.id);

    expect(res.status).toBe(403);
    // Better Auth fails closed: a refused switch leaves no active Airport at all.
    await user.get(`/airports/${airportB.id}`).expect(403);
    await setActiveAirport(user, airportA.id).expect(200);
    await user.get(`/airports/${airportA.id}`).expect(200);
  });

  it("a user of Airport A gets nothing from Airport B, even with B's ID", async () => {
    const user = await signIn(app, adminOfA);

    await user.get(`/airports/${airportB.id}`).expect(404);
    await user.get(`/airports/${airportB.id}/members`).expect(404);
    const members = await user.get(`/airports/${airportA.id}/members`).expect(200);
    const emails = members.body.map((m: { email: string }) => m.email);
    expect(emails).toContain(adminOfA);
    expect(emails).not.toContain(adminOfB);
  });

  it("returns an Airport not found response for document and report routes outside the active Airport", async () => {
    const admin = await signIn(app, adminOfA);

    for (const route of scopedDocuments) {
      await admin.get(`/airports/${airportB.id}/${route}`)
        .expect("Content-Type", /json/)
        .expect(404, { statusCode: 404, message: "Airport not found", error: "Not Found" });
    }
  });

  it("requires a session for document and report routes", async () => {
    const anonymous = request(app.getHttpServer());

    for (const route of scopedDocuments) {
      await anonymous.get(`/airports/${airportA.id}/${route}`)
        .expect("Content-Type", /json/)
        .expect(401, { statusCode: 401, message: "Unauthorized" });
    }
  });

  it("returns a role refusal for billing documents in the active Airport", async () => {
    const admin = await signIn(app, adminOfA);

    for (const route of scopedDocuments.filter((path) => path.startsWith("invoices"))) {
      await admin.get(`/airports/${airportA.id}/${route}`)
        .expect("Content-Type", /json/)
        .expect(403, {
          statusCode: 403,
          message: "Your Airport role does not permit this action",
          error: "Forbidden",
        });
    }
  });

  it("Better Auth's own Airport routes give a user of Airport A nothing from Airport B", async () => {
    const user = await signIn(app, adminOfA);

    const full = await user.get("/api/auth/organization/get-full-organization").query({ organizationId: airportB.id });
    const members = await user.get("/api/auth/organization/list-members").query({ organizationId: airportB.id });

    expect(full.status).toBe(403);
    expect(members.status).toBe(403);
  });

  it("a Super Admin works outside every Airport, so Airport routes refuse them", async () => {
    const airportPath = `/airports/${airportA.id}`;
    const forbidden = { statusCode: 403, message: "Choose an Airport to work in first", error: "Forbidden" };
    await superAdmin.get(airportPath).expect(403, forbidden);

    for (const route of scopedDocuments) {
      await superAdmin.get(`${airportPath}/${route}`)
        .expect("Content-Type", /json/)
        .expect(403, forbidden);
    }
  });
});
