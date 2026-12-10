import type { INestApplication } from "@nestjs/common";
import type { Airport, AirportMember, AirportRole } from "@runwayledger/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  addAirportAdmin, type Agent, bootApp, createAirport, ORIGIN, PASSWORD, signIn, signInAsNewSuperAdmin, testEmail,
} from "../test/http";

describe.skipIf(!process.env.DATABASE_URL)("Exchange rates", () => {
  let app: INestApplication;
  let superAdmin: Agent;
  let airport: Airport;
  let admin: Agent;
  let finance: Agent;
  let financeMember: AirportMember;

  const path = () => `/airports/${airport.id}/exchange-rates`;
  const addRate = (effectiveDate: string, bdtPerUsd: string) =>
    finance.post(path()).set("Origin", ORIGIN).send({ effectiveDate, bdtPerUsd });

  async function signInAs(role: AirportRole) {
    const email = testEmail(`exchange-rate-${role}`);
    const { body } = await admin.post(`/airports/${airport.id}/members`).set("Origin", ORIGIN)
      .send({ name: `Test ${role}`, email, password: PASSWORD, role }).expect(201);
    return { agent: await signIn(app, email), member: body as AirportMember };
  }

  beforeAll(async () => {
    app = await bootApp();
    superAdmin = await signInAsNewSuperAdmin(app);
  });

  beforeEach(async () => {
    airport = await createAirport(superAdmin);
    const adminEmail = testEmail("exchange-rate-admin");
    await addAirportAdmin(superAdmin, airport.id, adminEmail);
    admin = await signIn(app, adminEmail);
    ({ agent: finance, member: financeMember } = await signInAs("finance"));
  });

  afterAll(async () => { await app?.close(); });

  it("allows Finance to enter a dated USD-to-BDT Exchange rate", async () => {
    const response = await addRate("2030-01-05", "123.456789012345678900").expect(201);
    expect(response.body).toEqual({
      id: expect.any(String),
      effectiveDate: "2030-01-05",
      bdtPerUsd: "123.456789012345678900",
      recordedAt: expect.any(String),
    });
  });

  it("looks up the latest effective date on or before the requested day", async () => {
    const { body: future } = await addRate("2030-02-01", "125.20").expect(201);
    const { body: january } = await addRate("2030-01-05", "123.45").expect(201);

    expect((await finance.get(path()).query({ date: "2030-01-05" }).expect(200)).body).toEqual(january);
    expect((await finance.get(path()).query({ date: "2030-01-31" }).expect(200)).body).toEqual(january);
    expect((await finance.get(path()).query({ date: "2030-02-01" }).expect(200)).body).toEqual(future);
  });

  it("appends an audited correction for the same date and preserves the original rate", async () => {
    const date = "2030-01-05";
    const { body: original } = await addRate(date, "123.45").expect(201);
    const { body: corrected } = await addRate(date, "123.55").expect(201);
    expect(corrected).toMatchObject({ effectiveDate: date, bdtPerUsd: "123.55" });
    expect(corrected.id).not.toBe(original.id);
    expect((await finance.get(path()).query({ date: "2030-01-06" }).expect(200)).body).toEqual(corrected);

    await finance.patch(`${path()}/${original.id}`).set("Origin", ORIGIN).send({ bdtPerUsd: "999" }).expect(404);
    await finance.delete(`${path()}/${original.id}`).set("Origin", ORIGIN).expect(404);
    const log = await admin.get(`/airports/${airport.id}/audit-log`).expect(200);
    expect(log.body).toEqual(expect.arrayContaining([
      expect.objectContaining({
        actorId: financeMember.userId, action: "create", resourceType: "exchange_rate",
        resourceId: original.id, before: null, after: original, occurredAt: original.recordedAt,
      }),
      expect.objectContaining({
        actorId: financeMember.userId, action: "change", resourceType: "exchange_rate",
        resourceId: corrected.id, before: original, after: corrected, occurredAt: corrected.recordedAt,
      }),
    ]));
  });

  it("reports when no Exchange rate covers the requested date", async () => {
    const date = "2030-01-04";
    const empty = await finance.get(path()).query({ date }).expect(404);
    expect(empty.body.message).toBe("No Exchange rate for 2030-01-04");

    await addRate("2030-01-05", "123.45").expect(201);
    const beforeFirst = await finance.get(path()).query({ date }).expect(404);
    expect(beforeFirst.body.message).toBe(empty.body.message);
  });

  it("allows other Airport roles to look up rates and refuses their writes", async () => {
    const date = "2030-01-05";
    const { body: rate } = await addRate(date, "123.45").expect(201);
    const { agent: atc } = await signInAs("atc");
    const { agent: management } = await signInAs("management");
    for (const agent of [admin, atc, management]) {
      const response = await agent.get(path()).query({ date }).expect(200);
      expect(response.body).toEqual(rate);
      await agent.post(path()).set("Origin", ORIGIN).send({ effectiveDate: date, bdtPerUsd: "999" }).expect(403);
    }
    expect((await finance.get(path()).query({ date }).expect(200)).body).toEqual(rate);
  });

  it("keeps Exchange rates scoped to the active Airport", async () => {
    const date = "2030-01-05";
    const { body: rate } = await addRate(date, "123.45").expect(201);
    const other = await createAirport(superAdmin);
    const otherEmail = testEmail("exchange-rate-other-admin");
    await addAirportAdmin(superAdmin, other.id, otherEmail);
    const otherAdmin = await signIn(app, otherEmail);
    await otherAdmin.get(path()).query({ date }).expect(404);
    const ownLookup = await otherAdmin.get(`/airports/${other.id}/exchange-rates`).query({ date }).expect(404);
    expect(ownLookup.body.message).toBe("No Exchange rate for 2030-01-05");
    expect((await finance.get(path()).query({ date }).expect(200)).body).toEqual(rate);
  });

  it("refuses invalid dates and values that are not positive decimal strings", async () => {
    await addRate("2030-02-30", "123.45").expect(400);
    for (const bdtPerUsd of ["0.000", "-10", "1e2", "NaN", 123.45]) {
      await finance.post(path()).set("Origin", ORIGIN)
        .send({ effectiveDate: "2030-01-05", bdtPerUsd }).expect(400);
    }
    await finance.get(path()).query({ date: "2030-02-30" }).expect(400);
    await finance.get(path()).query({ date: "2030-01-05" }).expect(404);
  });

  it("records an unbroken audit history for concurrent same-date corrections", async () => {
    const date = "2030-01-05";
    const { body: original } = await addRate(date, "123.45").expect(201);
    const responses = await Promise.all([
      addRate(date, "123.55").expect(201),
      addRate(date, "123.65").expect(201),
    ]);
    const { body: last } = await finance.get(path()).query({ date }).expect(200);
    expect(responses.map(({ body }) => body)).toContainEqual(last);
    const first = responses.find(({ body }) => body.id !== last.id)?.body;
    expect(first).toBeDefined();
    const log = await admin.get(`/airports/${airport.id}/audit-log`).expect(200);
    expect(log.body).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: "change", before: original, after: first }),
      expect.objectContaining({ action: "change", before: first, after: last }),
    ]));
  });
});
