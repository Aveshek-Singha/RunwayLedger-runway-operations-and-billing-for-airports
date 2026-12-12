import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import type { AirportRole } from "@runwayledger/contracts";
import request from "supertest";
import { afterAll, beforeAll, describe, it } from "vitest";
import {
  addAirportAdmin, bootApp, createAirport, ORIGIN, PASSWORD, signIn, signInAsNewSuperAdmin, testEmail,
  type Agent,
} from "../test/http";

type Method = "get" | "post" | "patch" | "put" | "delete";
type Route = [method: Method, path: string];
const id = randomUUID();
const relatedId = randomUUID();

const routeGroups: { roles: AirportRole[]; routes: Route[] }[] = [
  {
    roles: ["airport_admin", "atc", "finance", "management"],
    routes: [
      ["get", ""], ["get", "/members"], ["get", "/runways"],
      ["get", `/runways/${id}/status`], ["get", `/runways/${id}/history`],
      ["get", "/operating-hours"], ["get", "/exchange-rates"], ["get", "/movements"],
      ["get", `/movements/${id}/history`],
    ],
  },
  {
    roles: ["airport_admin"],
    routes: [
      ["post", "/members"], ["patch", `/members/${id}`], ["delete", `/members/${id}`],
      ["post", "/runways"], ["patch", `/runways/${id}/status`], ["post", `/runways/${id}/retire`],
      ["put", "/operating-hours"], ["post", "/operating-hours/retire"], ["get", "/audit-log"],
      ["get", "/tariff-versions"], ["get", "/tariff-versions/effective"], ["post", "/tariff-versions"],
      ["patch", `/tariff-versions/${id}`],
      ...(["stands", "operators", "aircraft"].flatMap((resource): Route[] => [
        ["get", `/${resource}`], ["post", `/${resource}`],
        ["patch", `/${resource}/${id}`], ["post", `/${resource}/${id}/retire`],
      ])),
    ],
  },
  { roles: ["finance"], routes: [
    ["post", "/exchange-rates"], ["get", "/invoices"], ["get", "/invoices/balances"],
    ["post", `/invoices/${id}/payments`], ["post", `/invoices/${id}/issue`], ["get", `/invoices/${id}/pdf`],
    ["post", `/invoices/${id}/credit-notes`], ["get", `/invoices/${id}/credit-notes`],
    ["get", `/invoices/${id}/credit-notes/${relatedId}/pdf`], ["post", `/invoices/${id}/reprice`],
    ["post", `/invoices/${id}/manual-lines`], ["post", `/invoices/${id}/manual-lines/${relatedId}/remove`],
  ] },
  { roles: ["atc", "management"], routes: [["get", "/live-board"]] },
  {
    roles: ["atc"],
    routes: [
      ["get", "/arrivals"], ["get", "/arrivals/options"], ["post", "/arrivals/request-landing"],
      ["post", `/arrivals/${id}/hold`], ["post", `/arrivals/${id}/clear-to-land`],
      ["post", `/arrivals/${id}/record-landing`], ["post", `/arrivals/${id}/assign-stand`],
      ["get", "/departures"], ["post", "/departures/request-takeoff"],
      ["post", `/departures/${id}/wait-at-stand`], ["post", `/departures/${id}/clear-for-takeoff`],
      ["post", `/departures/${id}/record-departure`], ["post", `/movements/${id}/corrections`],
    ],
  },
  { roles: ["airport_admin", "atc", "management"], routes: [
    ["get", "/reports/options"], ["get", "/reports/movements"],
  ] },
  { roles: ["finance", "management"], routes: [
    ["get", "/reports/revenue/options"], ["get", "/reports/revenue/daily-revenue"],
  ] },
];

const airportRoutes = routeGroups.flatMap(({ roles, routes }) =>
  routes.map(([method, path]) => ({ method, path, roles })),
);

const unauthorized = { statusCode: 401, message: "Unauthorized" };
const wrongAirport = { statusCode: 404, message: "Airport not found", error: "Not Found" };
const noAirport = { statusCode: 403, message: "Choose an Airport to work in first", error: "Forbidden" };
const wrongRole = { statusCode: 403, message: "Your Airport role does not permit this action", error: "Forbidden" };
const notSuperAdmin = { statusCode: 403, message: "Insufficient permissions", error: "Forbidden" };

describe.skipIf(!process.env.DATABASE_URL)("Endpoint access refusals", () => {
  let app: INestApplication;
  let superAdmin: Agent;
  let belonging: [AirportRole, Agent][];
  let home: string;
  let other: string;

  beforeAll(async () => {
    app = await bootApp();
    superAdmin = await signInAsNewSuperAdmin(app);
    const airport = await createAirport(superAdmin);
    const otherAirport = await createAirport(superAdmin);
    home = `/airports/${airport.id}`;
    other = `/airports/${otherAirport.id}`;
    const adminEmail = testEmail("matrix-admin");
    await addAirportAdmin(superAdmin, airport.id, adminEmail);
    const admin = await signIn(app, adminEmail);
    belonging = [["airport_admin", admin]];
    for (const role of ["atc", "finance", "management"] as const) {
      const email = testEmail(`matrix-${role}`);
      await admin.post(`${home}/members`).set("Origin", ORIGIN)
        .send({ email, name: role, password: PASSWORD, role }).expect(201);
      belonging.push([role, await signIn(app, email)]);
    }
  });
  afterAll(async () => { await app?.close(); });

  it.each(airportRoutes)("$method $path enforces the Airport and its allowed roles", async ({ method, path, roles }) => {
    const billingWrite = method === "post" && (path.endsWith("/payments") || path.endsWith("/credit-notes"));
    const send = (session: Agent, airport: string) => {
      const call = session[method](airport + path).set("Origin", ORIGIN);
      return billingWrite ? call.send({ idempotencyKey: randomUUID() }) : call;
    };
    await send(request.agent(app.getHttpServer()), home)
      .expect("Content-Type", /json/).expect(401, unauthorized);
    await send(superAdmin, home).expect("Content-Type", /json/).expect(403, noAirport);

    for (const [role, session] of belonging) {
      if (!roles.includes(role)) {
        await send(session, home).expect("Content-Type", /json/).expect(403, wrongRole);
      }
    }
    const eligibleSession = belonging.find(([role]) => role === roles[0])![1];
    await send(eligibleSession, other).expect("Content-Type", /json/).expect(404, wrongAirport);
  });

  it.each<Route>([
    ["get", "/airports"], ["post", "/airports"], ["post", `/airports/${id}/admins`],
    ["get", "/aircraft-types/audit-log"], ["post", "/aircraft-types"], ["patch", `/aircraft-types/${id}`],
  ])("%s %s requires a signed-in Super Admin", async (method, path) => {
    await request(app.getHttpServer())[method](path).set("Origin", ORIGIN).expect(401, unauthorized);
    for (const [, session] of belonging) {
      await session[method](path).set("Origin", ORIGIN).expect(403, notSuperAdmin);
    }
  });

  it.each(["/aircraft-types", `/aircraft-types/${id}`])("requires a session for %s", async (path) => {
    await request(app.getHttpServer()).get(path).expect(401, unauthorized);
  });
});
