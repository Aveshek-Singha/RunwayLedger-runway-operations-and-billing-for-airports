import type { INestApplication } from "@nestjs/common";
import type { Airport, AirportMember, AuditEntry } from "@runwayledger/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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

const operatorInput = { name: "Test Operator", type: "domestic", billingContact: "billing@example.test" };

describe.skipIf(!process.env.DATABASE_URL)("Stands, Operators and aircraft", () => {
  let app: INestApplication;
  let superAdmin: Agent;
  let admin: Agent;
  let airport: Airport;
  let adminMember: AirportMember;
  let aircraftTypeId: string;

  const prefix = () => `/airports/${airport.id}`;
  const post = (resource: string, input: object) =>
    admin.post(`${prefix()}/${resource}`).set("Origin", ORIGIN).send(input);
  const change = (resource: string, id: string, input: object) =>
    admin.patch(`${prefix()}/${resource}/${id}`).set("Origin", ORIGIN).send(input);
  const retire = (resource: string, id: string) =>
    admin.post(`${prefix()}/${resource}/${id}/retire`).set("Origin", ORIGIN);
  const audit = async (): Promise<AuditEntry[]> => (await admin.get(`${prefix()}/audit-log`).expect(200)).body;

  beforeAll(async () => {
    app = await bootApp();
    superAdmin = await signInAsNewSuperAdmin(app);
    airport = await createAirport(superAdmin);
    const email = testEmail("registry-admin");
    adminMember = await addAirportAdmin(superAdmin, airport.id, email);
    admin = await signIn(app, email);
    const { body: aircraftType } = await superAdmin.post("/aircraft-types").set("Origin", ORIGIN)
      .send({ icaoCode: "QAC", category: "Test aircraft", mtowKg: 1000, seats: 4 }).expect(201);
    aircraftTypeId = aircraftType.id;
  });

  afterAll(async () => {
    await app?.close();
  });

  it("defines a stand at the active Airport and records who created it", async () => {
    const { body: stand } = await post("stands", { designator: " a01 " }).expect(201);
    expect(stand).toEqual({ id: expect.any(String), designator: "A01", retiredAt: null });
    expect((await admin.get(`${prefix()}/stands`).expect(200)).body).toContainEqual(stand);
    expect(await audit()).toContainEqual(expect.objectContaining({
      actorId: adminMember.userId,
      actorName: adminMember.name,
      resourceType: "stand",
      resourceId: stand.id,
      action: "create",
      before: null,
      after: stand,
      occurredAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
    }));
  });

  it("keeps a stand and its history when it is changed and retired", async () => {
    const { body: before } = await post("stands", { designator: "B01" }).expect(201);
    const { body: after } = await change("stands", before.id, { designator: "B02" }).expect(200);
    const { body: retired } = await retire("stands", before.id).expect(200);
    expect(after).toEqual({ ...before, designator: "B02" });
    expect(retired).toEqual({ ...after, retiredAt: expect.any(String) });
    expect((await admin.get(`${prefix()}/stands`).expect(200)).body).not.toContainEqual(retired);
    expect((await admin.get(`${prefix()}/stands?includeRetired=true`).expect(200)).body).toContainEqual(retired);
    await change("stands", before.id, { designator: "B03" }).expect(409);
    await retire("stands", before.id).expect(200);
    await admin.delete(`${prefix()}/stands/${before.id}`).set("Origin", ORIGIN).expect(404);
    const entries = (await audit()).filter((entry) => entry.resourceId === before.id);
    expect(entries).toHaveLength(3);
    expect(entries).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: "change", before, after }),
      expect.objectContaining({ action: "retire", before: after, after: retired, occurredAt: retired.retiredAt }),
    ]));
  });

  it("defaults Billing currency by Operator type and accepts either explicit currency for either type", async () => {
    for (const [input, billingCurrency] of [
      [{ icaoCode: "QDA", type: "domestic" }, "BDT"],
      [{ icaoCode: "QIA", type: "international" }, "USD"],
      [{ icaoCode: "QDB", type: "domestic", billingCurrency: "USD" }, "USD"],
      [{ icaoCode: "QIB", type: "international", billingCurrency: "BDT" }, "BDT"],
    ] as const) {
      const { body: created } = await post("operators", { ...operatorInput, ...input }).expect(201);
      expect(created).toMatchObject({ icaoCode: input.icaoCode, billingCurrency, retiredAt: null });
    }
  });

  it("changes and retires an Operator while retaining its audit snapshots", async () => {
    const { body: before } = await post("operators", { ...operatorInput, icaoCode: "QOP", iataCode: "Q1" }).expect(201);
    const { body: after } = await change("operators", before.id, {
      type: "international", billingCurrency: "BDT", billingContact: "new-billing@example.test", iataCode: null,
    }).expect(200);
    expect(after).toEqual({
      ...before, type: "international", billingCurrency: "BDT", billingContact: "new-billing@example.test", iataCode: null,
    });
    const { body: defaulted } = await change("operators", before.id, { billingCurrency: null }).expect(200);
    expect(defaulted.billingCurrency).toBe("USD");
    const { body: retired } = await retire("operators", before.id).expect(200);
    expect(retired.retiredAt).toEqual(expect.any(String));
    expect((await admin.get(`${prefix()}/operators`).expect(200)).body).not.toContainEqual(
      expect.objectContaining({ id: before.id }),
    );
    expect((await admin.get(`${prefix()}/operators?includeRetired=true`).expect(200)).body).toContainEqual(retired);
    expect(await audit()).toEqual(expect.arrayContaining([
      expect.objectContaining({ resourceId: before.id, action: "create", before: null, after: before }),
      expect.objectContaining({ resourceId: before.id, action: "change", before, after }),
      expect.objectContaining({ resourceId: before.id, action: "retire", before: defaulted, after: retired }),
    ]));
  });

  it("registers, changes and retires aircraft with an existing Aircraft type and active Operator", async () => {
    const { body: operator } = await post("operators", { ...operatorInput, icaoCode: "QAR" }).expect(201);
    const input = { registration: " s2-qa ", aircraftTypeId, operatorId: operator.id };
    const missingType = await post("aircraft", {
      ...input, aircraftTypeId: "00000000-0000-4000-8000-000000000001",
    }).expect(404);
    expect(missingType.body.message).toBe("Aircraft type not found");
    await post("aircraft", { ...input, operatorId: "00000000-0000-4000-8000-000000000002" }).expect(404);
    const { body: before } = await post("aircraft", input).expect(201);
    expect(before).toEqual({ ...input, id: expect.any(String), registration: "S2-QA", retiredAt: null });
    await retire("operators", operator.id).expect(409);
    const { body: after } = await change("aircraft", before.id, { registration: "S2-QB" }).expect(200);
    expect(after).toEqual({ ...before, registration: "S2-QB" });
    const { body: retired } = await retire("aircraft", before.id).expect(200);
    await retire("operators", operator.id).expect(200);
    await post("aircraft", { ...input, registration: "S2-QC" }).expect(409);
    const active = await admin.get(`${prefix()}/aircraft`).expect(200);
    expect(active.body).not.toContainEqual(expect.objectContaining({ id: before.id }));
    expect((await admin.get(`${prefix()}/aircraft?includeRetired=true`).expect(200)).body).toContainEqual(retired);
    expect(await audit()).toEqual(expect.arrayContaining([
      expect.objectContaining({ resourceType: "aircraft", resourceId: before.id, action: "create", after: before }),
      expect.objectContaining({ resourceId: before.id, action: "change", before, after }),
      expect.objectContaining({ resourceId: before.id, action: "retire", before: after, after: retired }),
    ]));
  });

  it("keeps Operators with the same ICAO code separate at two Airports", async () => {
    const { body: local } = await post("operators", { ...operatorInput, icaoCode: "QIS" }).expect(201);
    await post("operators", { ...operatorInput, icaoCode: " qis " }).expect(409);
    const otherAirport = await createAirport(superAdmin);
    const email = testEmail("other-registry-admin");
    await addAirportAdmin(superAdmin, otherAirport.id, email);
    const otherAdmin = await signIn(app, email);
    const otherPrefix = `/airports/${otherAirport.id}`;
    const { body: other } = await otherAdmin.post(`${otherPrefix}/operators`).set("Origin", ORIGIN)
      .send({ ...operatorInput, icaoCode: "QIS", name: "Other Airport Operator" }).expect(201);
    expect(other.id).not.toBe(local.id);
    expect((await otherAdmin.get(`${otherPrefix}/operators`).expect(200)).body).toEqual([other]);
    const localList = await admin.get(`${prefix()}/operators`).expect(200);
    expect(localList.body).toContainEqual(local);
    expect(localList.body).not.toContainEqual(other);
    await change("operators", other.id, { name: "Wrong Airport" }).expect(404);
    await retire("operators", other.id).expect(404);
    await post("aircraft", { registration: "S2-QX", aircraftTypeId, operatorId: other.id }).expect(404);
    const { body: otherAircraft } = await otherAdmin.post(`${otherPrefix}/aircraft`).set("Origin", ORIGIN)
      .send({ registration: "S2-QX", aircraftTypeId, operatorId: other.id }).expect(201);
    const { body: localAircraft } = await post("aircraft", { registration: "S2-QX", aircraftTypeId, operatorId: local.id })
      .expect(201);
    expect(localAircraft.id).not.toBe(otherAircraft.id);
    await change("aircraft", localAircraft.id, { operatorId: other.id }).expect(404);
    await retire("aircraft", otherAircraft.id).expect(404);
    await otherAdmin.get(`${prefix()}/aircraft`).expect(404);
    expect(await audit()).not.toContainEqual(expect.objectContaining({ resourceId: other.id }));
  });

  it("reserves registry management and billing contact access for Airport Admins", async () => {
    const email = testEmail("registry-atc");
    await post("members", { name: "ATC fixture", email, role: "atc", password: PASSWORD }).expect(201);
    const reader = await signIn(app, email);
    for (const resource of ["stands", "operators", "aircraft"]) {
      await reader.get(`${prefix()}/${resource}`).expect(403);
      await reader.post(`${prefix()}/${resource}`).set("Origin", ORIGIN).send({}).expect(403);
      await reader.patch(`${prefix()}/${resource}/test-id`).set("Origin", ORIGIN).send({}).expect(403);
      await reader.post(`${prefix()}/${resource}/test-id/retire`).set("Origin", ORIGIN).expect(403);
    }
  });

  it("never leaves active aircraft assigned to an Operator retired by a concurrent request", async () => {
    const { body: operator } = await post("operators", { ...operatorInput, icaoCode: "QRC" }).expect(201);
    const registration = "S2-RC";
    const [createResponse, retireResponse] = await Promise.all([
      post("aircraft", { registration, aircraftTypeId, operatorId: operator.id }),
      retire("operators", operator.id),
    ]);
    expect([createResponse.status, retireResponse.status]).toEqual(
      createResponse.status === 201 ? [201, 409] : [409, 200],
    );
    const operators = await admin.get(`${prefix()}/operators`).expect(200);
    const aircraft = await admin.get(`${prefix()}/aircraft`).expect(200);
    const activeOperator = operators.body.find((item: { id: string }) => item.id === operator.id);
    const activeAircraft = aircraft.body.find((item: { registration: string }) => item.registration === registration);
    expect(Boolean(activeOperator)).toBe(Boolean(activeAircraft));
  });
});
