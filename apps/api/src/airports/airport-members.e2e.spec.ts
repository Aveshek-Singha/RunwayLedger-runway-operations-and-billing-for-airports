import { Controller, Get, type INestApplication, Post } from "@nestjs/common";
import type { Airport, AirportRole } from "@runwayledger/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AirportScoped } from "../tenancy";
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
import { RequireAirportRoles } from "./airport-role.guard";

// Billing and Movements have no real routes yet. Exercise the same guards over HTTP.
@AirportScoped()
@Controller("airports/:airportId/test-permissions")
class RoleTestController {
  @RequireAirportRoles("finance")
  @Get("billing")
  viewBilling() {}

  @RequireAirportRoles("atc")
  @Post("movements")
  recordMovement() {}
}

describe.skipIf(!process.env.DATABASE_URL)("Airport users and roles", () => {
  let app: INestApplication;
  let airport: Airport;
  let superAdmin: Agent;
  let admin: Agent;
  const membersPath = () => `/airports/${airport.id}/members`;
  const addMember = (email: string, role: AirportRole, password?: string) =>
    admin.post(membersPath()).set("Origin", ORIGIN).send({ email, name: "Airport user", password, role });

  beforeAll(async () => {
    app = await bootApp([RoleTestController]);
    superAdmin = await signInAsNewSuperAdmin(app);
    airport = await createAirport(superAdmin);
    const adminEmail = testEmail("airport-admin");
    await addAirportAdmin(superAdmin, airport.id, adminEmail);
    admin = await signIn(app, adminEmail);
  });

  afterAll(async () => {
    await app?.close();
  });

  it("an Airport Admin adds a new ATC user who can sign in to their Airport", async () => {
    const email = testEmail("atc");
    const created = await addMember(email, "atc", PASSWORD).expect(201);
    expect(created.body).toEqual({
      userId: expect.any(String),
      email,
      name: "Airport user",
      role: "atc",
    });

    const member = await signIn(app, email);
    await member.get(`/airports/${airport.id}`).expect(200);
  });

  it("changing a user's role affects only the Airport where the change was made", async () => {
    const otherAirport = await createAirport(superAdmin);
    const email = testEmail("two-airports");
    const member = await addAirportAdmin(superAdmin, otherAirport.id, email);
    await addMember(email, "atc").expect(201);

    await admin
      .patch(`${membersPath()}/${member.userId}`)
      .set("Origin", ORIGIN)
      .send({ role: "finance" })
      .expect(200);

    const current = await admin.get(membersPath()).expect(200);
    expect(current.body).toContainEqual({ ...member, role: "finance" });
    const otherAdmin = await signIn(app, email);
    const other = await otherAdmin.get(`/airports/${otherAirport.id}/members`).expect(200);
    expect(other.body).toContainEqual(member);
  });

  it("removing a member revokes their active access but keeps their other Airport membership", async () => {
    const otherAirport = await createAirport(superAdmin);
    const email = testEmail("remove-member");
    const added = await addMember(email, "management", PASSWORD).expect(201);
    await addAirportAdmin(superAdmin, otherAirport.id, email);
    const member = await signIn(app, email);

    await admin.delete(`${membersPath()}/${added.body.userId}`).set("Origin", ORIGIN).expect(204);

    await member.get(`/airports/${airport.id}`).expect(403);
    await member
      .post("/api/auth/organization/set-active")
      .set("Origin", ORIGIN)
      .send({ organizationId: otherAirport.id })
      .expect(200);
    await member.get(`/airports/${otherAirport.id}`).expect(200);
  });

  it("adding an existing Airport member again reports a conflict and preserves their role", async () => {
    const email = testEmail("duplicate-member");
    await addMember(email, "finance", PASSWORD).expect(201);

    await addMember(email, "atc").expect(409);

    const members = await admin.get(membersPath()).expect(200);
    expect(members.body).toContainEqual(expect.objectContaining({ email, role: "finance" }));
  });

  it("concurrent additions of the same new user create one Airport membership", async () => {
    const email = testEmail("concurrent-member");
    const results = await Promise.all([
      addMember(email, "finance", PASSWORD),
      addMember(email, "finance", PASSWORD),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
  });

  it.each([
    { role: "atc", billingStatus: 403, movementStatus: 201 },
    { role: "finance", billingStatus: 200, movementStatus: 403 },
    { role: "management", billingStatus: 403, movementStatus: 403 },
  ] as const)("applies the Airport role permissions for $role", async ({ role, billingStatus, movementStatus }) => {
    const email = testEmail(role);
    const added = await addMember(email, role, PASSWORD).expect(201);
    const member = await signIn(app, email);
    const airportPath = `/airports/${airport.id}`;
    const target = `${membersPath()}/${added.body.userId}`;

    await member.get(airportPath).expect(200);
    await member.get(`${airportPath}/test-permissions/billing`).expect(billingStatus);
    await member.post(`${airportPath}/test-permissions/movements`).set("Origin", ORIGIN).send({}).expect(movementStatus);
    await member
      .post(membersPath())
      .set("Origin", ORIGIN)
      .send({ email: testEmail("forbidden-add"), name: "Airport user", role: "atc", password: PASSWORD })
      .expect(403);
    await member.patch(target).set("Origin", ORIGIN).send({ role: "airport_admin" }).expect(403);
    await member.delete(target).set("Origin", ORIGIN).expect(403);
  });

  it("an Airport Admin cannot add, re-role or remove members at another Airport", async () => {
    const otherAirport = await createAirport(superAdmin);
    const email = testEmail("other-airport");
    const otherMember = await addAirportAdmin(superAdmin, otherAirport.id, email);
    const otherMembersPath = `/airports/${otherAirport.id}/members`;

    await admin
      .post(otherMembersPath)
      .set("Origin", ORIGIN)
      .send({ email: testEmail("cross-airport-add"), name: "Airport user", role: "atc", password: PASSWORD })
      .expect(404);
    await admin
      .patch(`${otherMembersPath}/${otherMember.userId}`)
      .set("Origin", ORIGIN)
      .send({ role: "management" })
      .expect(404);
    await admin.delete(`${otherMembersPath}/${otherMember.userId}`).set("Origin", ORIGIN).expect(404);
    await admin
      .patch(`${membersPath()}/${otherMember.userId}`)
      .set("Origin", ORIGIN)
      .send({ role: "management" })
      .expect(404);
    await admin.delete(`${membersPath()}/${otherMember.userId}`).set("Origin", ORIGIN).expect(404);
  });

  it("the Super Admin system role cannot be assigned or used as an Airport role", async () => {
    const input = { email: testEmail("wrong-role"), name: "Airport user", password: PASSWORD, role: "super_admin" };

    await admin.post(membersPath()).set("Origin", ORIGIN).send(input).expect(400);
    await superAdmin.post(membersPath()).set("Origin", ORIGIN).send({ ...input, role: "atc" }).expect(403);
  });
});
