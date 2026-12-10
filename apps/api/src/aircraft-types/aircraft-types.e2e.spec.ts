import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaService } from "../prisma/prisma.service";
import {
  addAirportAdmin, bootApp, createAirport, ORIGIN, PASSWORD, signIn, signInAsNewSuperAdmin, testEmail, type Agent,
} from "../test/http";

const cataloguePath = "/aircraft-types";
const auditPath = `${cataloguePath}/audit-log`;
const aircraftType = { icaoCode: "A320", category: "Jet", mtowKg: 78000.5, seats: 180 };

describe.skipIf(!process.env.DATABASE_URL)("Aircraft type catalogue", () => {
  let app: INestApplication;
  let superAdmin: Agent;

  beforeAll(async () => {
    app = await bootApp();
    superAdmin = await signInAsNewSuperAdmin(app);
  });

  afterAll(async () => {
    await app?.close();
  });

  it("a Super Admin creates a shared Aircraft type and can read its audit entry", async () => {
    const session = await superAdmin.get("/api/auth/get-session").expect(200);
    const { body: created } = await superAdmin
      .post(cataloguePath)
      .set("Origin", ORIGIN)
      .send({ ...aircraftType, icaoCode: " a320 " })
      .expect(201);
    expect(created).toEqual({ id: expect.any(String), ...aircraftType });
    expect((await superAdmin.get(`${cataloguePath}/${created.id}`).expect(200)).body).toEqual(created);
    expect((await superAdmin.get(cataloguePath).expect(200)).body).toContainEqual(created);

    const { body: audit } = await superAdmin.get(auditPath).expect(200);
    expect(audit).toContainEqual(expect.objectContaining({
      actorId: session.body.user.id,
      actorName: "Super Admin",
      action: "create",
      resourceType: "aircraft_type",
      resourceId: created.id,
      before: null,
      after: created,
      occurredAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
    }));
  });

  it("a Super Admin corrects an Aircraft type and the audit log preserves both values", async () => {
    const { body: before } = await superAdmin.post(cataloguePath).set("Origin", ORIGIN)
      .send({ ...aircraftType, icaoCode: "A321" }).expect(201);
    const path = `${cataloguePath}/${before.id}`;
    const { body: after } = await superAdmin.patch(path).set("Origin", ORIGIN)
      .send({ mtowKg: 90000.25, seats: 0 }).expect(200);

    expect(after).toEqual({ ...before, mtowKg: 90000.25, seats: 0 });
    expect((await superAdmin.get(path).expect(200)).body).toEqual(after);
    const { body: audit } = await superAdmin.get(auditPath).expect(200);
    expect(audit).toContainEqual(expect.objectContaining({
      action: "change",
      resourceId: before.id,
      before,
      after,
    }));
  });

  it("Airport roles at two Airports see the same catalogue and cannot write or see its audit log", async () => {
    const { body: shared } = await superAdmin.post(cataloguePath).set("Origin", ORIGIN)
      .send({ ...aircraftType, icaoCode: "AT76" }).expect(201);
    const path = `${cataloguePath}/${shared.id}`;
    const airportA = await createAirport(superAdmin);
    const airportB = await createAirport(superAdmin);
    const emailA = testEmail("catalogue-admin-a");
    const emailB = testEmail("catalogue-admin-b");
    await addAirportAdmin(superAdmin, airportA.id, emailA);
    await addAirportAdmin(superAdmin, airportB.id, emailB);
    const adminA = await signIn(app, emailA);
    const adminB = await signIn(app, emailB);
    const readers = [adminA, adminB];

    for (const role of ["atc", "finance", "management"]) {
      const email = testEmail(`catalogue-${role}`);
      await adminB.post(`/airports/${airportB.id}/members`).set("Origin", ORIGIN)
        .send({ name: "Catalogue reader", email, password: PASSWORD, role }).expect(201);
      readers.push(await signIn(app, email));
    }
    for (const reader of readers) {
      expect((await reader.get(cataloguePath).expect(200)).body).toContainEqual(shared);
      expect((await reader.get(path).expect(200)).body).toEqual(shared);
      await reader.post(cataloguePath).set("Origin", ORIGIN).send(aircraftType).expect(403);
      await reader.patch(path).set("Origin", ORIGIN).send({ seats: 11 }).expect(403);
      await reader.get(auditPath).expect(403);
    }

    const runway = await adminA.post(`/airports/${airportA.id}/runways`).set("Origin", ORIGIN)
      .send({ designator: "09/27", status: "open" }).expect(201);
    const ownLog = await adminA.get(`/airports/${airportA.id}/audit-log`).expect(200);
    expect(ownLog.body.map((entry: { resourceId: string }) => entry.resourceId)).toEqual([runway.body.id]);
    expect((await adminB.get(`/airports/${airportB.id}/audit-log`).expect(200)).body).toEqual([]);
    await adminB.get(`/airports/${airportA.id}/audit-log`).expect(404);
    const globalLog = await superAdmin.get(auditPath).expect(200);
    expect(globalLog.body.every((entry: { resourceType: string }) => entry.resourceType === "aircraft_type")).toBe(true);
  });

  it("validates catalogue commands and keeps a single entry per normalized ICAO code", async () => {
    const { body: created } = await superAdmin.post(cataloguePath).set("Origin", ORIGIN)
      .send({ ...aircraftType, icaoCode: "B738" }).expect(201);
    await superAdmin.post(cataloguePath).set("Origin", ORIGIN)
      .send({ ...aircraftType, icaoCode: " b738 " }).expect(409);
    await superAdmin.post(cataloguePath).set("Origin", ORIGIN)
      .send({ ...aircraftType, icaoCode: "BAD-CODE", category: " ", mtowKg: -1, seats: 1.5 }).expect(400);
    await superAdmin.patch(`${cataloguePath}/${created.id}`).set("Origin", ORIGIN)
      .send({ airportId: "not-a-catalogue-field", seats: 100 }).expect(400);
    await superAdmin.patch(`${cataloguePath}/${created.id}`).set("Origin", ORIGIN)
      .send({}).expect(400);
    await superAdmin.delete(`${cataloguePath}/${created.id}`).set("Origin", ORIGIN).expect(404);
    const { body: audit } = await superAdmin.get(auditPath).expect(200);
    expect(audit.filter((entry: { resourceId: string }) => entry.resourceId === created.id)).toHaveLength(1);
    expect((await superAdmin.get(`${cataloguePath}/${created.id}`).expect(200)).body).toEqual(created);
  });

  it("does not serve the catalogue or its audit log to anonymous requests", async () => {
    const anonymous = request(app.getHttpServer());
    await anonymous.get(cataloguePath).expect(401);
    await anonymous.get(auditPath).expect(401);
  });

  it("rolls back a catalogue write when the audit insert fails", async () => {
    const prisma = app.get(PrismaService);
    await prisma.$executeRaw`
      ALTER TABLE audit_entries ADD CONSTRAINT test_refuse_aircraft_type_audit
      CHECK (("after"->>'icaoCode') IS DISTINCT FROM 'B789') NOT VALID
    `;
    try {
      await superAdmin.post(cataloguePath).set("Origin", ORIGIN)
        .send({ ...aircraftType, icaoCode: "B789" }).expect(500);
      const { body: catalogue } = await superAdmin.get(cataloguePath).expect(200);
      expect(catalogue).not.toContainEqual(expect.objectContaining({ icaoCode: "B789" }));
    } finally {
      await prisma.$executeRaw`ALTER TABLE audit_entries DROP CONSTRAINT test_refuse_aircraft_type_audit`;
    }
  });
});
