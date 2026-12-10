import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import {
  addAirportAdmin,
  airportInput,
  bootApp,
  createAirport,
  ORIGIN,
  signIn,
  signInAsNewSuperAdmin,
  testEmail,
  type Agent,
} from "../test/http";

// Needs a real Postgres with migrations applied: `pnpm db:up` and `db:migrate` locally; CI does both.
describe.skipIf(!process.env.DATABASE_URL)("Airports", () => {
  let app: INestApplication;
  let superAdmin: Agent;

  beforeAll(async () => {
    app = await bootApp();
    superAdmin = await signInAsNewSuperAdmin(app);
  });

  afterAll(async () => {
    await app?.close();
  });

  it("a Super Admin creates an Airport and finds it in the list of Airports", async () => {
    const input = airportInput({ name: "Cox's Bazar", timezone: "Asia/Dhaka", vatRateBasisPoints: 1500 });

    const created = await superAdmin.post("/airports").set("Origin", ORIGIN).send(input).expect(201);

    expect(created.body).toMatchObject({
      id: expect.any(String),
      name: "Cox's Bazar",
      icaoCode: input.icaoCode,
      iataCode: input.iataCode,
      timezone: "Asia/Dhaka",
      baseCurrency: "BDT",
      vatRateBasisPoints: 1500,
    });
    const list = await superAdmin.get("/airports").expect(200);
    expect(list.body).toContainEqual(expect.objectContaining({ id: created.body.id, name: "Cox's Bazar" }));
  });

  it("a Super Admin adds an Airport's first Airport Admin, who can then sign in to that Airport", async () => {
    const airport = await createAirport(superAdmin);
    const email = testEmail("admin");

    const added = await addAirportAdmin(superAdmin, airport.id, email);

    expect(added).toMatchObject({ email, role: "airport_admin" });
    const admin = await signIn(app, email);
    const airports = await admin.get("/api/auth/organization/list").expect(200);
    expect(airports.body.map((a: { id: string }) => a.id)).toEqual([airport.id]);
  });

  it("refuses an Airport whose input breaks a rule, naming the field", async () => {
    const res = await superAdmin
      .post("/airports")
      .set("Origin", ORIGIN)
      .send(airportInput({ timezone: "Dhaka time" }))
      .expect(400);

    expect(res.body.issues).toContainEqual(expect.objectContaining({ path: "timezone" }));
  });

  it("refuses a second Airport with the same ICAO code", async () => {
    const first = await createAirport(superAdmin);
    await superAdmin
      .post("/airports")
      .set("Origin", ORIGIN)
      .send(airportInput({ icaoCode: first.icaoCode }))
      .expect(409);
  });

  it("an Airport Admin cannot create Airports, list them or add Airport Admins", async () => {
    const airport = await createAirport(superAdmin);
    const email = testEmail("admin");
    await addAirportAdmin(superAdmin, airport.id, email);
    const admin = await signIn(app, email);

    await admin.post("/airports").set("Origin", ORIGIN).send(airportInput()).expect(403);
    await admin.get("/airports").expect(403);
    await admin
      .post(`/airports/${airport.id}/admins`)
      .set("Origin", ORIGIN)
      .send({ name: "Sneaky", email: testEmail("sneaky"), password: "password-123" })
      .expect(403);
  });

  it("an Airport Admin cannot create, rename or delete an Airport through Better Auth's own routes", async () => {
    const airport = await createAirport(superAdmin);
    const email = testEmail("admin");
    await addAirportAdmin(superAdmin, airport.id, email);
    const admin = await signIn(app, email);

    const create = await admin
      .post("/api/auth/organization/create")
      .set("Origin", ORIGIN)
      .send({ name: "Rogue Airport", slug: `rogue-${airport.id}` });
    const rename = await admin
      .post("/api/auth/organization/update")
      .set("Origin", ORIGIN)
      .send({ organizationId: airport.id, data: { name: "Renamed" } });
    const remove = await admin
      .post("/api/auth/organization/delete")
      .set("Origin", ORIGIN)
      .send({ organizationId: airport.id });

    expect([create.status, rename.status, remove.status]).toEqual([403, 403, 404]);
    const after = await admin.get(`/airports/${airport.id}`).expect(200);
    expect(after.body.name).toBe(airport.name);
  });

  it("an Airport Admin cannot add members through Better Auth's own routes", async () => {
    const airport = await createAirport(superAdmin);
    const email = testEmail("admin");
    await addAirportAdmin(superAdmin, airport.id, email);
    const admin = await signIn(app, email);

    const invite = await admin
      .post("/api/auth/organization/invite-member")
      .set("Origin", ORIGIN)
      .send({ email: testEmail("invitee"), role: "atc", organizationId: airport.id });

    expect(invite.status).toBe(403);
  });

  it("nobody signed in can create Airports", async () => {
    await request(app.getHttpServer()).post("/airports").send(airportInput()).expect(401);
  });
});
