import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import type { Airport, AirportMember } from "@runwayledger/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addAirportAdmin, bootApp, createAirport, ORIGIN, PASSWORD, signIn, signInAsNewSuperAdmin, testEmail, type Agent } from "../test/http";

import { TenantDatabase } from "../tenancy";

const landing = { chargeType: "Landing charge", basis: "per1000KgMtow", rateMinor: 12000, conditions: { direction: "arrival" } };

describe.skipIf(!process.env.DATABASE_URL)("Tariff versions", () => {
  let app: INestApplication;
  let superAdmin: Agent;
  let admin: Agent;
  let airport: Airport;
  let member: AirportMember;
  const path = () => `/airports/${airport.id}/tariff-versions`;
  const create = (effectiveFrom: string, extra = {}) => admin
    .post(path()).set("Origin", ORIGIN).send({ effectiveFrom, approvedById: member.userId, rules: [landing], ...extra });

  beforeAll(async () => {
    app = await bootApp();
    superAdmin = await signInAsNewSuperAdmin(app);
  });

  beforeEach(async () => {
    airport = await createAirport(superAdmin);
    const email = testEmail("tariff-admin");
    member = await addAirportAdmin(superAdmin, airport.id, email);
    admin = await signIn(app, email);
  });

  afterAll(async () => { await app?.close(); });

  it("creates a BDT Tariff version and records the approver and audit entry", async () => {
    const { body: version } = await create("2030-01-01").expect(201);
    expect(version).toEqual({
      id: expect.any(String), effectiveFrom: "2030-01-01", effectiveTo: null,
      approvedById: member.userId, approvedByName: member.name, baseCurrency: "BDT", rules: [landing], usedAt: null,
    });
    expect((await admin.get(path()).expect(200)).body).toContainEqual(version);
    const log = await admin.get(`/airports/${airport.id}/audit-log`).expect(200);
    expect(log.body).toContainEqual(expect.objectContaining({
      actorId: member.userId, resourceType: "tariff_version", resourceId: version.id, action: "create",
      before: null, after: version, occurredAt: expect.any(String),
    }));
  });

  it("uses the Airport's local date and closes the prior version without a gap", async () => {
    const { body: first } = await create("2030-01-01").expect(201);
    const { body: second } = await create("2030-02-01").expect(201);
    const closed = { ...first, effectiveTo: second.effectiveFrom };
    expect((await admin.get(path()).expect(200)).body).toEqual([second, closed]);
    const effective = (at: string) => admin.get(`${path()}/effective`).query({ at });
    await effective("2029-12-31T17:59:59Z").expect(404);
    expect((await effective("2030-01-31T17:59:59Z").expect(200)).body).toEqual(closed);
    expect((await effective("2030-01-31T18:00:00Z").expect(200)).body).toEqual(second);
    expect((await effective("2030-02-01T00:00:00+06:00").expect(200)).body).toEqual(second);
    const log = await admin.get(`/airports/${airport.id}/audit-log`).expect(200);
    expect(log.body).toContainEqual(expect.objectContaining({
      action: "change", resourceId: first.id, before: first, after: closed,
    }));
  });

  it("refuses overlapping or explicitly gapped windows", async () => {
    const { body: first } = await create("2030-01-01").expect(201);
    await create("2030-01-01").expect(409);
    await create("2029-12-31").expect(409);
    await create("2030-02-01", { effectiveTo: "2030-03-01" }).expect(400);
    expect((await admin.get(path()).expect(200)).body).toEqual([first]);
  });

  it("audits changes while unused and locks the rules and approver when first used", async () => {
    const { body: first } = await create("2030-01-01").expect(201);
    const change = (rateMinor: number) => admin.patch(`${path()}/${first.id}`).set("Origin", ORIGIN)
      .send({ rules: [{ ...landing, rateMinor }], approvedById: member.userId });
    const { body: changed } = await change(15000).expect(200);
    expect(changed.rules).toEqual([{ ...landing, rateMinor: 15000 }]);
    const log = await admin.get(`/airports/${airport.id}/audit-log`).expect(200);
    expect(log.body).toContainEqual(expect.objectContaining({
      action: "change", resourceId: first.id, before: first, after: changed,
    }));
    const usedAt = new Date("2030-01-08T00:00:00Z");
    const database = app.get(TenantDatabase);
    await database.run(airport.id, (tx) =>
      tx.tariffVersion.update({ where: { id: first.id }, data: { usedAt } }),
    );
    await change(20000).expect(409);
    await expect(database.run(airport.id, (tx) =>
      tx.tariffVersion.update({ where: { id: first.id }, data: { approvedByName: "Changed name" } }),
    )).rejects.toThrow(/already priced a Movement/);
    const { body: successor } = await create("2030-02-01").expect(201);
    expect((await admin.get(path()).expect(200)).body).toEqual([
      successor, { ...changed, usedAt: usedAt.toISOString(), effectiveTo: successor.effectiveFrom },
    ]);
  });

  it("accepts the engine's unit, time, slab and percentage rules", async () => {
    const rules = [
      landing,
      {
        chargeType: "Parking", basis: "perHour", time: "parking", conditions: { overnight: true },
        slabs: [{ upTo: 2.5, rateMinor: 0 }, { upTo: null, rateMinor: 500 }],
      },
      { chargeType: "Discount", basis: "percentage", effect: "discount", rateBps: 1500 },
    ];
    const { body: version } = await create("2030-01-01", { rules }).expect(201);
    expect(version.rules).toEqual(rules);
  });

  it("refuses invalid rule shapes, rates, schedules and approvers", async () => {
    const invalidRules = [
      [],
      [{ ...landing, basis: "perHour" }],
      [{ ...landing, rateMinor: 1.25 }],
      [{ ...landing, conditions: { overnight: "yes" } }],
      [{ ...landing, slabs: [{ upTo: null, rateMinor: 100 }] }],
      [{ chargeType: "Parking", basis: "perParkingNight", slabs: [{ upTo: 2, rateMinor: 100 }] }],
      [{
        chargeType: "Parking", basis: "perParkingNight",
        slabs: [{ upTo: 2, rateMinor: 100 }, { upTo: 1, rateMinor: 150 }, { upTo: null, rateMinor: 250 }],
      }],
      [{ chargeType: "Discount", basis: "percentage", effect: "discount", rateBps: 10001 }],
    ];
    for (const rules of invalidRules) await create("2030-01-01", { rules }).expect(400);
    await create("2030-01-01", { approvedById: randomUUID() }).expect(400);
    expect((await admin.get(path()).expect(200)).body).toEqual([]);
    expect((await admin.get(`/airports/${airport.id}/audit-log`).expect(200)).body).toEqual([]);
  });

  it("restricts Tariff versions to the active Airport and writes to BDT Airports", async () => {
    const { body: version } = await create("2030-01-01").expect(201);
    const other = await createAirport(superAdmin, { baseCurrency: "USD" });
    const otherEmail = testEmail("other-tariff-admin");
    const otherMember = await addAirportAdmin(superAdmin, other.id, otherEmail);
    const otherAdmin = await signIn(app, otherEmail);
    const otherPath = `/airports/${other.id}/tariff-versions`;
    await otherAdmin.get(path()).expect(404);
    expect((await otherAdmin.get(otherPath).expect(200)).body).toEqual([]);
    const database = app.get(TenantDatabase);
    expect(await database.run(other.id, (tx) => tx.tariffVersion.findMany())).toEqual([]);

    const usd = await otherAdmin.post(otherPath).set("Origin", ORIGIN)
      .send({ effectiveFrom: "2030-01-01", approvedById: otherMember.userId, rules: [landing] }).expect(400);
    expect(usd.body.message).toBe("Tariff versions require a BDT Airport");
    const financeEmail = testEmail("tariff-finance");
    await admin.post(`/airports/${airport.id}/members`).set("Origin", ORIGIN)
      .send({ name: "Finance", email: financeEmail, password: PASSWORD, role: "finance" }).expect(201);
    const finance = await signIn(app, financeEmail);
    await finance.post(path()).set("Origin", ORIGIN)
      .send({ effectiveFrom: "2030-02-01", approvedById: member.userId, rules: [landing] }).expect(403);
    expect((await admin.get(path()).expect(200)).body).toEqual([version]);
  });


  it("uses the same timezone aliases as Airport configuration", async () => {
    const other = await createAirport(superAdmin, { timezone: "IST" });
    const email = testEmail("tariff-timezone-admin");
    const approver = await addAirportAdmin(superAdmin, other.id, email);
    const localAdmin = await signIn(app, email);
    const localPath = `/airports/${other.id}/tariff-versions`;
    const { body: version } = await localAdmin.post(localPath).set("Origin", ORIGIN)
      .send({ effectiveFrom: "2030-01-02", approvedById: approver.userId, rules: [landing] }).expect(201);
    const effective = (at: string) => localAdmin.get(`${localPath}/effective`).query({ at });
    await effective("2030-01-01T18:29:59Z").expect(404);
    expect((await effective("2030-01-01T18:30:00Z").expect(200)).body).toEqual(version);
  });

});
