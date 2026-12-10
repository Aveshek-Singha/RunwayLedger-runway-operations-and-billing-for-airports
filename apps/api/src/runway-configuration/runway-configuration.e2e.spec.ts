import type { INestApplication } from "@nestjs/common";
import type { Airport, AirportMember, Runway } from "@runwayledger/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaService } from "../prisma/prisma.service";
import {
  addAirportAdmin,
  bootApp,
  createAirport,
  ORIGIN,
  PASSWORD,
  signIn,
  signInAsNewSuperAdmin,
  testEmail,
  type Agent,
} from "../test/http";
import { ConfigurationClock } from "./configuration-clock";

describe.skipIf(!process.env.DATABASE_URL)("Runway configuration", () => {
  let app: INestApplication;
  let airport: Airport;
  let superAdmin: Agent;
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
    superAdmin = await signInAsNewSuperAdmin(app);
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

  it("Airport operating hours are a weekly schedule in local time and each replacement is audited", async () => {
    const path = `${airportPath()}/operating-hours`;
    const empty = await admin.get(path).expect(200);
    expect(empty.body).toEqual({ timezone: "Asia/Dhaka", windows: null });

    now = new Date("2026-06-04T08:00:00.000Z");
    const firstWindows = [
      { weekday: 1, opensAt: "06:00", closesAt: "14:00" },
      { weekday: 1, opensAt: "18:00", closesAt: "24:00" },
      { weekday: 2, opensAt: "00:00", closesAt: "02:00" },
    ];
    const created = await admin.put(path).set("Origin", ORIGIN).send({ windows: [...firstWindows].reverse() }).expect(200);
    expect(created.body).toEqual({ timezone: "Asia/Dhaka", windows: firstWindows });
    const createdAt = now.toISOString();

    now = new Date("2026-06-04T09:00:00.000Z");
    const replacement = [{ weekday: 3, opensAt: "00:00", closesAt: "24:00" }];
    const updated = await admin.put(path).set("Origin", ORIGIN).send({ windows: replacement }).expect(200);
    expect(updated.body).toEqual({ timezone: "Asia/Dhaka", windows: replacement });
    expect((await admin.get(path).expect(200)).body).toEqual(updated.body);

    const log = await admin.get(`${airportPath()}/audit-log`).expect(200);
    expect(log.body).toContainEqual(expect.objectContaining({
      actorId: adminMember.userId,
      action: "create",
      resourceType: "operating_hours",
      before: null,
      after: created.body,
      occurredAt: createdAt,
    }));
    expect(log.body).toContainEqual(expect.objectContaining({
      actorId: adminMember.userId,
      action: "change",
      resourceType: "operating_hours",
      before: created.body,
      after: updated.body,
      occurredAt: now.toISOString(),
    }));
  });

  it("retiring operating hours clears the active schedule and preserves its audit history", async () => {
    const path = `${airportPath()}/operating-hours`;
    now = new Date("2026-06-05T08:00:00.000Z");
    const { body: closedWeek } = await admin.put(path).set("Origin", ORIGIN).send({ windows: [] }).expect(200);
    expect(closedWeek).toEqual({ timezone: "Asia/Dhaka", windows: [] });
    await admin.delete(path).set("Origin", ORIGIN).expect(404);
    now = new Date("2026-06-05T09:00:00.000Z");

    const retired = await admin.post(`${path}/retire`).set("Origin", ORIGIN).expect(200);
    expect(retired.body).toEqual({ timezone: "Asia/Dhaka", windows: null });
    expect((await admin.get(path).expect(200)).body).toEqual(retired.body);

    const log = await admin.get(`${airportPath()}/audit-log`).expect(200);
    expect(log.body).toContainEqual(expect.objectContaining({
      actorId: adminMember.userId,
      action: "retire",
      resourceType: "operating_hours",
      before: closedWeek,
      after: retired.body,
      occurredAt: now.toISOString(),
    }));
  });

  it.each([
    { role: "atc", designator: "01/19" },
    { role: "finance", designator: "02/20" },
    { role: "management", designator: "03/21" },
  ])("$role has read-only access to runway configuration", async ({ role, designator }) => {
    const runway = await createRunway(designator);
    const email = testEmail(role);
    await admin.post(`${airportPath()}/members`).set("Origin", ORIGIN)
      .send({ name: "Configuration reader", email, password: PASSWORD, role }).expect(201);
    const reader = await signIn(app, email);
    const runwayPath = `${runwaysPath()}/${runway.id}`;
    const hoursPath = `${airportPath()}/operating-hours`;

    expect((await reader.get(runwaysPath()).expect(200)).body).toContainEqual(runway);
    await reader.get(`${runwayPath}/history`).expect(200);
    await reader.get(hoursPath).expect(200);
    await reader.post(runwaysPath()).set("Origin", ORIGIN).send({ designator: "06/24", status: "open" }).expect(403);
    await reader.patch(`${runwayPath}/status`).set("Origin", ORIGIN).send({ status: "closed" }).expect(403);
    await reader.post(`${runwayPath}/retire`).set("Origin", ORIGIN).expect(403);
    await reader.put(hoursPath).set("Origin", ORIGIN).send({ windows: [] }).expect(403);
    await reader.post(`${hoursPath}/retire`).set("Origin", ORIGIN).expect(403);
    await reader.get(`${airportPath()}/audit-log`).expect(403);
  });

  it("Airport configuration and audit entries stay scoped to the active Airport", async () => {
    const otherAirport = await createAirport(superAdmin);
    const email = testEmail("other-airport-admin");
    await addAirportAdmin(superAdmin, otherAirport.id, email);
    const otherAdmin = await signIn(app, email);
    const otherPath = `/airports/${otherAirport.id}`;
    const runway = await createRunway("13/31");

    await otherAdmin.get(`${airportPath()}/runways`).expect(404);
    await otherAdmin.get(`${airportPath()}/operating-hours`).expect(404);
    await otherAdmin.get(`${airportPath()}/audit-log`).expect(404);
    await otherAdmin.get(`${otherPath}/runways/${runway.id}/history`).expect(404);
    await otherAdmin.patch(`${otherPath}/runways/${runway.id}/status`).set("Origin", ORIGIN)
      .send({ status: "closed" }).expect(404);
    expect((await otherAdmin.get(`${otherPath}/runways`).expect(200)).body).toEqual([]);
    expect((await otherAdmin.get(`${otherPath}/audit-log`).expect(200)).body).toEqual([]);
  });

  it("rejects overlapping hours and leaves the saved schedule and audit log intact", async () => {
    const path = `${airportPath()}/operating-hours`;
    const original = await admin.get(path).expect(200);
    const logPath = `${airportPath()}/audit-log`;
    const originalLog = await admin.get(logPath).expect(200);
    const invalid = await admin.put(path).set("Origin", ORIGIN).send({
      windows: [
        { weekday: 4, opensAt: "08:00", closesAt: "14:00" },
        { weekday: 4, opensAt: "12:00", closesAt: "18:00" },
      ],
    }).expect(400);
    expect(invalid.body.issues).toContainEqual(expect.objectContaining({ message: "Operating hours must not overlap" }));
    expect((await admin.get(path).expect(200)).body).toEqual(original.body);
    expect((await admin.get(logPath).expect(200)).body).toEqual(originalLog.body);
  });

  it("concurrent status changes preserve both history entries and each audit before value", async () => {
    now = new Date("2026-06-06T08:00:00.000Z");
    const runway = await createRunway("10/28");
    const path = `${runwaysPath()}/${runway.id}`;
    now = new Date("2026-06-06T10:00:00.000Z");
    await Promise.all([
      admin.patch(`${path}/status`).set("Origin", ORIGIN).send({ status: "closed" }).expect(200),
      admin.patch(`${path}/status`).set("Origin", ORIGIN).send({ status: "maintenance" }).expect(200),
    ]);
    const { body: history } = await admin.get(`${path}/history`).expect(200);
    expect(history).toHaveLength(3);
    expect(history.slice(1)).toEqual(expect.arrayContaining([
      { status: "closed", changedAt: now.toISOString() },
      { status: "maintenance", changedAt: now.toISOString() },
    ]));
    const log = await admin.get(`${airportPath()}/audit-log`).expect(200);
    expect(log.body).toEqual(expect.arrayContaining([
      expect.objectContaining({
        resourceId: runway.id,
        before: expect.objectContaining({ status: "open" }),
        after: expect.objectContaining({ status: history[1].status }),
      }),
      expect.objectContaining({
        resourceId: runway.id,
        before: expect.objectContaining({ status: history[1].status }),
        after: expect.objectContaining({ status: history[2].status }),
      }),
    ]));
  });

  it("rolls back runway creation if Postgres refuses its audit entry", async () => {
    const prisma = app.get(PrismaService);
    await prisma.$executeRaw`
      ALTER TABLE audit_entries ADD CONSTRAINT test_refuse_runway_audit
      CHECK (("after"->>'designator') IS DISTINCT FROM '07/25') NOT VALID
    `;
    try {
      await admin.post(runwaysPath()).set("Origin", ORIGIN)
        .send({ designator: "07/25", status: "open" }).expect(500);
      const list = await admin.get(runwaysPath()).expect(200);
      expect(list.body).not.toContainEqual(expect.objectContaining({ designator: "07/25" }));
    } finally {
      await prisma.$executeRaw`ALTER TABLE audit_entries DROP CONSTRAINT test_refuse_runway_audit`;
    }
  });
});
