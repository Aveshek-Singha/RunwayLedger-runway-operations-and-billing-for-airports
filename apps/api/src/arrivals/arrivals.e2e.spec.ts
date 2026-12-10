import type { INestApplication } from "@nestjs/common";
import type { Aircraft, Airport, AirportMember, Operator } from "@runwayledger/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaService } from "../prisma/prisma.service";
import { ConfigurationClock } from "../runway-configuration/configuration-clock";
import {
  addAirportAdmin, type Agent, bootApp, createAirport, ORIGIN, PASSWORD, signIn, signInAsNewSuperAdmin, testEmail,
} from "../test/http";

describe.skipIf(!process.env.DATABASE_URL)("Arrival Movements", () => {
  let app: INestApplication;
  let superAdmin: Agent;
  let airport: Airport;
  let admin: Agent;
  let atc: Agent;
  let atcMember: AirportMember;
  let aircraftTypeId: string;
  let operator: Operator;
  let aircraft: Aircraft;
  let now: Date;

  const airportPath = () => `/airports/${airport.id}`;
  const path = () => `${airportPath()}/arrivals`;
  const configure = (resource: string, input: object) =>
    admin.post(`${airportPath()}/${resource}`).set("Origin", ORIGIN).send(input);

  const requestLanding = (fields: object = {}) => atc.post(`${path()}/request-landing`).set("Origin", ORIGIN).send({
    flightNumber: "TST101",
    aircraftId: aircraft.id,
    operatorId: operator.id,
    route: "domestic",
    traffic: "passenger",
    passengers: 52,
    ...fields,
  });

  beforeAll(async () => {
    app = await bootApp([], (builder) => builder.overrideProvider(ConfigurationClock).useValue({ now: () => now }));
    superAdmin = await signInAsNewSuperAdmin(app);
    const response = await superAdmin.post("/aircraft-types").set("Origin", ORIGIN)
      .send({ icaoCode: "QARR", category: "Test aircraft", mtowKg: 20000, seats: 80 }).expect(201);
    aircraftTypeId = response.body.id;
  });

  beforeEach(async () => {
    now = new Date("2030-01-07T02:00:00.000Z"); // Monday at 08:00 at the Airport.
    airport = await createAirport(superAdmin);
    const adminEmail = testEmail("arrival-admin");
    await addAirportAdmin(superAdmin, airport.id, adminEmail);
    admin = await signIn(app, adminEmail);
    const atcEmail = testEmail("arrival-atc");
    const atcResponse = await configure("members", {
      name: "Test ATC", email: atcEmail, password: PASSWORD, role: "atc",
    }).expect(201);
    atcMember = atcResponse.body;
    atc = await signIn(app, atcEmail);
    const operatorResponse = await configure("operators", {
      name: "Test Operator", icaoCode: "QAR", type: "domestic", billingContact: "billing@example.test",
    }).expect(201);
    operator = operatorResponse.body;
    const aircraftResponse = await configure("aircraft", {
      registration: "TST-ARR", aircraftTypeId, operatorId: operator.id,
    }).expect(201);
    aircraft = aircraftResponse.body;
  });

  afterAll(async () => { await app?.close(); });

  it("records a landing request with its Movement details, time and ATC user", async () => {
    const { body: arrival } = await requestLanding().expect(201);
    expect(arrival).toEqual({
      id: expect.any(String),
      flightNumber: "TST101",
      aircraft: { id: aircraft.id, registration: aircraft.registration },
      operator: { id: operator.id, name: operator.name },
      route: "domestic",
      passengers: 52,
      cargoKg: null,
      latestEntry: {
        state: "landing_requested", sequence: 1, actorId: atcMember.userId, occurredAt: now.toISOString(),
        runway: null, stand: null,
      },
    });
  });

  it("clears a requested arrival on an open runway at the start of Airport-local operating hours", async () => {
    const { body: runway } = await configure("runways", { designator: "09/27", status: "open" }).expect(201);
    await admin.put(`${airportPath()}/operating-hours`).set("Origin", ORIGIN)
      .send({ windows: [{ weekday: 1, opensAt: "08:00", closesAt: "09:00" }] }).expect(200);
    const { body: arrival } = await requestLanding().expect(201);
    const { body: cleared } = await atc.post(`${path()}/${arrival.id}/clear-to-land`).set("Origin", ORIGIN)
      .send({ runwayId: runway.id }).expect(200);

    expect(cleared).toEqual({
      ...arrival,
      latestEntry: {
        state: "cleared_to_land", sequence: 2, actorId: atcMember.userId, occurredAt: now.toISOString(),
        runway: { id: runway.id, designator: "09/27" }, stand: null,
      },
    });
  });

  it("records the landing and releases the cleared runway for the next arrival", async () => {
    const { body: runway } = await configure("runways", { designator: "09/27", status: "open" }).expect(201);
    await admin.put(`${airportPath()}/operating-hours`).set("Origin", ORIGIN)
      .send({ windows: [{ weekday: 1, opensAt: "08:00", closesAt: "09:00" }] }).expect(200);
    const { body: first } = await requestLanding().expect(201);
    const { body: otherAircraft } = await configure("aircraft", {
      registration: "TST-SECOND", aircraftTypeId, operatorId: operator.id,
    }).expect(201);
    const { body: second } = await requestLanding({ flightNumber: "TST102", aircraftId: otherAircraft.id }).expect(201);
    const clear = (id: string) => atc.post(`${path()}/${id}/clear-to-land`).set("Origin", ORIGIN)
      .send({ runwayId: runway.id });
    await clear(first.id).expect(200);
    const held = await clear(second.id).expect(409);
    expect(held.body.message).toContain("occupied");

    now = new Date("2030-01-07T02:02:00Z");
    const landing = await atc.post(`${path()}/${first.id}/record-landing`).set("Origin", ORIGIN).expect(200);
    expect(landing.body.latestEntry).toEqual({
      state: "landed", sequence: 3, actorId: atcMember.userId, occurredAt: now.toISOString(),
      runway: { id: runway.id, designator: "09/27" }, stand: null,
    });
    await clear(second.id).expect(200);
  });

  it("includes an arrival in the open list until ATC assigns an active stand", async () => {
    const { body: runway } = await configure("runways", { designator: "09/27", status: "open" }).expect(201);
    const { body: stand } = await configure("stands", { designator: "A01" }).expect(201);
    await admin.put(`${airportPath()}/operating-hours`).set("Origin", ORIGIN)
      .send({ windows: [{ weekday: 1, opensAt: "08:00", closesAt: "09:00" }] }).expect(200);
    const { body: arrival } = await requestLanding().expect(201);
    expect((await atc.get(path()).expect(200)).body).toEqual([arrival]);
    await atc.post(`${path()}/${arrival.id}/clear-to-land`).set("Origin", ORIGIN).send({ runwayId: runway.id }).expect(200);
    const { body: landed } = await atc.post(`${path()}/${arrival.id}/record-landing`).set("Origin", ORIGIN).expect(200);
    expect((await atc.get(path()).expect(200)).body).toEqual([landed]);

    now = new Date("2030-01-07T02:07:00Z");
    const { body: onStand } = await atc.post(`${path()}/${arrival.id}/assign-stand`).set("Origin", ORIGIN)
      .send({ standId: stand.id }).expect(200);
    expect(onStand.latestEntry).toEqual({
      state: "on_stand", sequence: 4, actorId: atcMember.userId, occurredAt: now.toISOString(),
      runway: { id: runway.id, designator: "09/27" }, stand: { id: stand.id, designator: "A01" },
    });
    expect((await atc.get(path()).expect(200)).body).toEqual([]);
  });

  it("shows ATC the active aircraft, stands and runway availability for the Airport", async () => {
    const { body: runway } = await configure("runways", { designator: "09/27", status: "open" }).expect(201);
    const { body: stand } = await configure("stands", { designator: "A01" }).expect(201);
    await admin.put(`${airportPath()}/operating-hours`).set("Origin", ORIGIN)
      .send({ windows: [{ weekday: 1, opensAt: "08:00", closesAt: "09:00" }] }).expect(200);
    const { body: options } = await atc.get(`${path()}/options`).expect(200);
    expect(options).toEqual({
      timezone: "Asia/Dhaka",
      aircraft: [{ id: aircraft.id, registration: aircraft.registration, operator: { id: operator.id, name: operator.name } }],
      runways: [{ id: runway.id, designator: "09/27", unavailableReason: null }],
      stands: [{ id: stand.id, designator: "A01" }],
    });
    now = new Date("2030-01-07T03:00:00Z");
    const { body: closed } = await atc.get(`${path()}/options`).expect(200);
    expect(closed.runways).toEqual([{ id: runway.id, designator: "09/27", unavailableReason: "outside Airport operating hours" }]);
  });

  it("names the unavailable runway rule and leaves the landing request in place", async () => {
    const { body: runway } = await configure("runways", { designator: "09/27", status: "open" }).expect(201);
    const { body: arrival } = await requestLanding().expect(201);
    const clear = () => atc.post(`${path()}/${arrival.id}/clear-to-land`).set("Origin", ORIGIN)
      .send({ runwayId: runway.id }).expect(409);
    expect((await clear()).body.message).toContain("operating hours are not configured");

    await admin.put(`${airportPath()}/operating-hours`).set("Origin", ORIGIN)
      .send({ windows: [{ weekday: 1, opensAt: "07:00", closesAt: "08:00" }] }).expect(200);
    expect((await clear()).body.message).toContain("outside Airport operating hours");
    for (const [status, reason] of [["closed", "closed"], ["maintenance", "under maintenance"]]) {
      await admin.patch(`${airportPath()}/runways/${runway.id}/status`).set("Origin", ORIGIN).send({ status }).expect(200);
      expect((await clear()).body.message).toContain(reason);
    }
    expect((await atc.get(path()).expect(200)).body).toEqual([arrival]);
  });

  it("refuses skipped or repeated steps and names the required state", async () => {
    const { body: stand } = await configure("stands", { designator: "A01" }).expect(201);
    const { body: runway } = await configure("runways", { designator: "09/27", status: "open" }).expect(201);
    await admin.put(`${airportPath()}/operating-hours`).set("Origin", ORIGIN)
      .send({ windows: [{ weekday: 1, opensAt: "08:00", closesAt: "09:00" }] }).expect(200);
    const { body: arrival } = await requestLanding().expect(201);
    const command = (action: string) => atc.post(`${path()}/${arrival.id}/${action}`).set("Origin", ORIGIN);
    expect((await command("record-landing").expect(409)).body.message).toContain("Cleared to land");
    expect((await command("assign-stand").send({ standId: stand.id }).expect(409)).body.message).toContain("Landed");
    const response = await command("clear-to-land").send({ runwayId: runway.id }).expect(200);
    expect((await command("clear-to-land").send({ runwayId: runway.id }).expect(409)).body.message).toContain("Landing requested");
    expect((await atc.get(path()).expect(200)).body).toEqual([response.body]);
  });

  it("rejects database UPDATE and DELETE on Movement history and still returns the original entry", async () => {
    const { body: arrival } = await requestLanding().expect(201);
    const prisma = app.get(PrismaService);
    await expect(prisma.$executeRaw`
      UPDATE movement_entries SET occurred_at = '2030-01-07T00:00:00' WHERE airport_id = ${airport.id} AND movement_id = ${arrival.id}
    `).rejects.toThrow(/Movement history is append-only/);
    await expect(prisma.$executeRaw`
      DELETE FROM movement_entries WHERE airport_id = ${airport.id} AND movement_id = ${arrival.id}
    `).rejects.toThrow(/Movement history is append-only/);
    expect((await atc.get(path()).expect(200)).body).toEqual([arrival]);
  });

  it("allows only ATC to record steps within the active Airport", async () => {
    const { body: arrival } = await requestLanding().expect(201);
    const financeEmail = testEmail("arrival-finance");
    await configure("members", { name: "Test Finance", email: financeEmail, password: PASSWORD, role: "finance" }).expect(201);
    const finance = await signIn(app, financeEmail);
    for (const agent of [admin, finance]) {
      await agent.post(`${path()}/request-landing`).set("Origin", ORIGIN).expect(403);
      await agent.post(`${path()}/${arrival.id}/record-landing`).set("Origin", ORIGIN).expect(403);
    }
    const other = await createAirport(superAdmin);
    await atc.get(`/airports/${other.id}/arrivals`).expect(404);
    await atc.post(`/airports/${other.id}/arrivals/${arrival.id}/record-landing`).set("Origin", ORIGIN).expect(404);
  });

  it("records cargo in kg and rejects invalid traffic data or an unrelated Operator", async () => {
    const { body: otherOperator } = await configure("operators", {
      name: "Other Test Operator", icaoCode: "QAO", type: "domestic", billingContact: "billing@example.test",
    }).expect(201);
    await requestLanding({ operatorId: otherOperator.id }).expect(400);
    await requestLanding({ passengers: 1.5 }).expect(400);
    await requestLanding({ cargoKg: 1 }).expect(400);
    const { body: cargo } = await requestLanding({
      route: "international", traffic: "cargo", passengers: undefined, cargoKg: 1200.5,
    }).expect(201);
    expect(cargo).toMatchObject({ route: "international", passengers: null, cargoKg: 1200.5 });
  });

  it("lets only one of two simultaneous clearances reserve the same runway", async () => {
    const { body: runway } = await configure("runways", { designator: "09/27", status: "open" }).expect(201);
    await admin.put(`${airportPath()}/operating-hours`).set("Origin", ORIGIN)
      .send({ windows: [{ weekday: 1, opensAt: "08:00", closesAt: "09:00" }] }).expect(200);
    const { body: otherAircraft } = await configure("aircraft", {
      registration: "TST-SECOND", aircraftTypeId, operatorId: operator.id,
    }).expect(201);
    const { body: first } = await requestLanding().expect(201);
    const { body: second } = await requestLanding({ flightNumber: "TST102", aircraftId: otherAircraft.id }).expect(201);
    const results = await Promise.all([first.id, second.id].map((id) => atc.post(`${path()}/${id}/clear-to-land`)
      .set("Origin", ORIGIN).send({ runwayId: runway.id })));
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(results.find(({ status }) => status === 409)?.body.message).toContain("occupied");
  });
});
