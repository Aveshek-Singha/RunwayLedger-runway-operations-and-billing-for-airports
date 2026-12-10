import type { INestApplication } from "@nestjs/common";
import type { Airport, AirportMember, Runway } from "@runwayledger/contracts";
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
import { ConfigurationClock } from "./configuration-clock";

describe.skipIf(!process.env.DATABASE_URL)("Runway configuration", () => {
  let app: INestApplication;
  let airport: Airport;
  let admin: Agent;
  let adminMember: AirportMember;
  let now = new Date("2026-06-01T08:00:00.000Z");
  const airportPath = () => `/airports/${airport.id}`;
  const runwaysPath = () => `${airportPath()}/runways`;

  async function createRunway(designator: string, status: Runway["status"] = "open"): Promise<Runway> {
    const { body } = await admin.post(runwaysPath()).set("Origin", ORIGIN).send({ designator, status }).expect(201);
    return body;
  }

  beforeAll(async () => {
    app = await bootApp([], (builder) => builder.overrideProvider(ConfigurationClock).useValue({ now: () => now }));
    const superAdmin = await signInAsNewSuperAdmin(app);
    airport = await createAirport(superAdmin);
    const email = testEmail("runway-admin");
    adminMember = await addAirportAdmin(superAdmin, airport.id, email);
    admin = await signIn(app, email);
  });

  afterAll(async () => {
    await app?.close();
  });

  it("an Airport Admin creates a runway with a dated status and a matching audit entry", async () => {
    const runway = await createRunway(" 09l/27r ");
    expect(runway).toEqual({
      id: expect.any(String),
      designator: "09L/27R",
      status: "open",
      statusChangedAt: now.toISOString(),
      retiredAt: null,
    });

    const listed = await admin.get(runwaysPath()).expect(200);
    expect(listed.body).toContainEqual(runway);
    const log = await admin.get(`${airportPath()}/audit-log`).expect(200);
    expect(log.body).toContainEqual(expect.objectContaining({
      actorId: adminMember.userId,
      actorName: adminMember.name,
      action: "create",
      resourceType: "runway",
      resourceId: runway.id,
      before: null,
      after: runway,
      occurredAt: runway.statusChangedAt,
    }));
  });

  it("a status change preserves the earlier status and can be read at either time", async () => {
    now = new Date("2026-06-02T08:00:00.000Z");
    const runway = await createRunway("04/22");
    const runwayPath = `${runwaysPath()}/${runway.id}`;
    now = new Date("2026-06-02T10:00:00.000Z");

    const { body: closed } = await admin.patch(`${runwayPath}/status`).set("Origin", ORIGIN)
      .send({ status: "closed" }).expect(200);

    const prior = await admin.get(`${runwayPath}/status`).query({ at: "2026-06-02T09:00:00.000Z" }).expect(200);
    const atChange = await admin.get(`${runwayPath}/status`).query({ at: now.toISOString() }).expect(200);
    expect(prior.body).toEqual({ status: "open", changedAt: runway.statusChangedAt });
    expect(atChange.body).toEqual({ status: "closed", changedAt: now.toISOString() });
    const history = await admin.get(`${runwayPath}/history`).expect(200);
    expect(history.body).toEqual([prior.body, atChange.body]);
    await admin.get(`${runwayPath}/status`).query({ at: "2026-06-02T07:00:00Z" }).expect(404);

    const log = await admin.get(`${airportPath()}/audit-log`).expect(200);
    expect(log.body).toContainEqual(expect.objectContaining({
      action: "change",
      resourceId: runway.id,
      before: runway,
      after: closed,
      occurredAt: now.toISOString(),
    }));
  });

  it("retirement hides a runway from active use and keeps its history and audit entry", async () => {
    now = new Date("2026-06-03T08:00:00.000Z");
    const runway = await createRunway("18/36", "maintenance");
    const runwayPath = `${runwaysPath()}/${runway.id}`;
    await admin.delete(runwayPath).set("Origin", ORIGIN).expect(404);
    now = new Date("2026-06-03T12:00:00.000Z");

    const { body: retired } = await admin.post(`${runwayPath}/retire`).set("Origin", ORIGIN).expect(200);
    expect(retired).toEqual({ ...runway, retiredAt: now.toISOString() });

    const active = await admin.get(runwaysPath()).expect(200);
    expect(active.body).not.toContainEqual(expect.objectContaining({ id: runway.id }));
    const includingRetired = await admin.get(runwaysPath()).query({ includeRetired: true }).expect(200);
    expect(includingRetired.body).toContainEqual(retired);
    const history = await admin.get(`${runwayPath}/history`).expect(200);
    expect(history.body).toEqual([{ status: "maintenance", changedAt: runway.statusChangedAt }]);
    await admin.get(`${runwayPath}/status`).query({ at: runway.statusChangedAt }).expect(200);
    await admin.get(`${runwayPath}/status`).query({ at: now.toISOString() }).expect(404);
    await admin.patch(`${runwayPath}/status`).set("Origin", ORIGIN).send({ status: "open" }).expect(409);

    const log = await admin.get(`${airportPath()}/audit-log`).expect(200);
    expect(log.body).toContainEqual(expect.objectContaining({
      action: "retire",
      resourceId: runway.id,
      before: runway,
      after: retired,
      occurredAt: now.toISOString(),
    }));
  });
});
