import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import type { Aircraft, Airport, AirportMember, Operator } from "@runwayledger/contracts";
import { io, type Socket } from "socket.io-client";
import request from "supertest";
import { setTimeout as delay } from "node:timers/promises";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaService } from "../prisma/prisma.service";
import { ConfigurationClock } from "../runway-configuration/configuration-clock";
import {
  addAirportAdmin, type Agent, bootApp, createAirport, ORIGIN, PASSWORD, signIn, signInAsNewSuperAdmin, testEmail,
} from "../test/http";

describe.skipIf(!process.env.DATABASE_URL)("Airport Movements", () => {
  let app: INestApplication;
  let superAdmin: Agent;
  let airport: Airport;
  let admin: Agent;
  let atc: Agent;
  let atcEmail: string;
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

  async function setupAirport() {
    now = new Date("2030-01-07T02:00:00.000Z"); // Monday at 08:00 at the Airport.
    airport = await createAirport(superAdmin);
    const adminEmail = testEmail("arrival-admin");
    await addAirportAdmin(superAdmin, airport.id, adminEmail);
    admin = await signIn(app, adminEmail);
    atcEmail = testEmail("arrival-atc");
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
  }

  beforeEach(setupAirport);

  afterAll(async () => { await app?.close(); });

  async function invoiceFinance(financeEmail = testEmail("invoice-finance")) {
    await configure("members", {
      name: "Invoice Finance", email: financeEmail, password: PASSWORD, role: "finance",
    }).expect(201);
    return signIn(app, financeEmail);
  }

  async function recordInvoiceLanding(
    held = false, flightNumber = "TST101", runwayDesignator = "09/27", overrides: object = {},
  ) {
    const { body: runway } = await configure("runways", {
      designator: runwayDesignator, status: held ? "closed" : "open",
    }).expect(201);
    await admin.put(`${airportPath()}/operating-hours`).set("Origin", ORIGIN)
      .send({ windows: [{ weekday: 1, opensAt: "08:00", closesAt: "09:00" }] }).expect(200);
    const { body: arrival } = await requestLanding({
      ...(held ? { priority: true, emergency: true } : {}), ...overrides, flightNumber,
    }).expect(201);
    if (held) {
      await atc.post(`${path()}/${arrival.id}/hold`).set("Origin", ORIGIN).send({ delayReason: "runway_closed" }).expect(200);
      await admin.patch(`${airportPath()}/runways/${runway.id}/status`).set("Origin", ORIGIN).send({ status: "open" }).expect(200);
      now = new Date("2030-01-07T02:10:00Z");
    }
    await atc.post(`${path()}/${arrival.id}/clear-to-land`).set("Origin", ORIGIN)
      .send({ runwayId: runway.id }).expect(200);
    await atc.post(`${path()}/${arrival.id}/record-landing`).set("Origin", ORIGIN).expect(200);
    return arrival;
  }

  async function draftArrivalInvoice(finance: Agent) {
    await configure("tariff-versions", {
      effectiveFrom: "2030-01-01", approvedById: atcMember.userId,
      rules: [{ chargeType: "Landing charge", basis: "flat", rateMinor: 10000 }],
    }).expect(201);
    const arrival = await recordInvoiceLanding();
    const invoicesPath = `${airportPath()}/invoices`;
    const list = async () => (await finance.get(invoicesPath).expect(200)).body;
    await expect.poll(list, { timeout: 10000 }).toMatchObject([
      { movementId: arrival.id, status: "draft" },
    ]);
    const [draft] = await list();
    if (!draft) throw new Error("No draft Invoice was created for the landing");
    return draft;
  }

  async function issueArrivalInvoice(finance: Agent) {
    const draft = await draftArrivalInvoice(finance);
    const { body: issued } = await finance.post(`${airportPath()}/invoices/${draft.id}/issue`).set("Origin", ORIGIN).expect(200);
    return issued;
  }

  it("reports completed Movements by Airport date, Operator and runway", async () => {
    const arrival = await recordInvoiceLanding();
    await requestLanding({ flightNumber: "TST102" }).expect(201);
    const endpoint = `${airportPath()}/reports/movements`;
    const { body } = await atc.get(endpoint).query({
      from: "2030-01-07", to: "2030-01-07", operatorId: operator.id,
    }).expect(200);
    expect(body.timezone).toBe("Asia/Dhaka");
    expect(body.tables).toEqual([{
      title: "Completed Movements",
      columns: ["Movement", "Direction", "Aircraft", "Operator", "Runway", "Completed (Airport time)"],
      rows: [[arrival.flightNumber, "Arrival", "TST-ARR", "Test Operator", "09/27", "2030-01-07 08:00:00"]],
    }]);
    expect((await admin.get(endpoint).query({ to: "2030-01-06" }).expect(200)).body.tables[0].rows).toEqual([]);
    const { body: runway } = await configure("runways", { designator: "10/28", status: "open" }).expect(201);
    expect((await atc.get(endpoint).query({ runwayId: runway.id }).expect(200)).body.tables[0].rows).toEqual([]);
    await atc.get(endpoint).query({ from: "2030-01-08", to: "2030-01-07" }).expect(400);
    const other = await createAirport(superAdmin);
    await atc.get(`/airports/${other.id}/reports/movements`).expect(404);
  });

  it("reports the live queue for both directions and removes a cleared Arrival", async () => {
    await recordInvoiceLanding(false, "TST100", "09/27");
    const { body: arrival } = await requestLanding().expect(201);
    const { body: stand } = await configure("stands", { designator: "A01" }).expect(201);
    await atc.post(`${airportPath()}/departures/request-takeoff`).set("Origin", ORIGIN).send({
      details: { flightNumber: "TST201", aircraftId: aircraft.id, operatorId: operator.id,
        route: "domestic", traffic: "passenger", passengers: 18 },
      parking: { standId: stand.id },
    }).expect(201);
    const endpoint = `${airportPath()}/reports/live-queue`;
    const queue = async () => (await atc.get(endpoint).query({ operatorId: operator.id }).expect(200)).body.tables[0].rows;
    expect(await queue()).toEqual([
      ["TST101", "Arrival", "TST-ARR", "Test Operator", "Requested", "2030-01-07 08:00:00", 0, null],
      ["TST201", "Departure", "TST-ARR", "Test Operator", "Requested", "2030-01-07 08:00:00", 0, null],
    ]);
    const { body: runway } = await configure("runways", { designator: "10/28", status: "open" }).expect(201);
    await atc.post(`${path()}/${arrival.id}/clear-to-land`).set("Origin", ORIGIN)
      .send({ runwayId: runway.id }).expect(200);
    expect((await queue()).map((row: unknown[]) => row[0])).toEqual(["TST201"]);
    await atc.get(endpoint).query({ runwayId: runway.id }).expect(400);
  });

  it("averages holding from the first hold to landing clearance for held Arrivals", async () => {
    await recordInvoiceLanding(true);
    await recordInvoiceLanding(false, "TST102", "10/28");
    now = new Date("2030-01-07T03:10:00Z");
    const { body: waiting } = await requestLanding({ flightNumber: "TST103" }).expect(201);
    await atc.post(`${path()}/${waiting.id}/hold`).set("Origin", ORIGIN)
      .send({ delayReason: "outside_operating_hours" }).expect(200);
    const endpoint = `${airportPath()}/reports/holding`;
    const { body } = await atc.get(endpoint).query({ from: "2030-01-07", to: "2030-01-07" }).expect(200);
    expect(body.tables[0].rows).toEqual([[1, 10]]);
    expect((await atc.get(endpoint).query({ to: "2030-01-06" }).expect(200)).body.tables[0].rows)
      .toEqual([[0, null]]);
  });

  it("reports landing and take-off clearance activity and coded delays", async () => {
    await recordInvoiceLanding(true);
    const { body: runway } = await configure("runways", { designator: "10/28", status: "closed" }).expect(201);
    const { body: stand } = await configure("stands", { designator: "A01" }).expect(201);
    const { body: departure } = await atc.post(`${airportPath()}/departures/request-takeoff`).set("Origin", ORIGIN)
      .send({
        details: { flightNumber: "TST201", aircraftId: aircraft.id, operatorId: operator.id,
          route: "domestic", traffic: "passenger", passengers: 18 },
        parking: { standId: stand.id },
      }).expect(201);
    const command = (action: string) => atc.post(`${airportPath()}/departures/${departure.id}/${action}`).set("Origin", ORIGIN);
    const status = (status: string) => admin.patch(`${airportPath()}/runways/${runway.id}/status`)
      .set("Origin", ORIGIN).send({ status }).expect(200);
    // Both runways are unavailable when the departure enters the queue.
    const { body: runways } = await admin.get(`${airportPath()}/runways`).expect(200);
    const landingRunway = runways.find((row: { designator: string }) => row.designator === "09/27");
    await admin.patch(`${airportPath()}/runways/${landingRunway.id}/status`).set("Origin", ORIGIN)
      .send({ status: "closed" }).expect(200);
    await command("wait-at-stand").send({ delayReason: "runway_closed" }).expect(200);
    await status("maintenance");
    now = new Date("2030-01-07T02:12:00Z");
    await command("wait-at-stand").send({ delayReason: "runway_maintenance" }).expect(200);
    await status("open");
    now = new Date("2030-01-07T02:16:00Z");
    await command("clear-for-takeoff").send({ runwayId: runway.id }).expect(200);
    const endpoint = `${airportPath()}/reports/clearances`;
    const { body } = await atc.get(endpoint).expect(200);
    expect(body.tables[0].rows).toEqual([
      ["TST101", "Arrival", "TST-ARR", "Test Operator", "09/27", "2030-01-07 08:10:00", "Test ATC", 10, "runway_closed"],
      ["TST201", "Departure", "TST-ARR", "Test Operator", "10/28", "2030-01-07 08:16:00", "Test ATC", 6, "runway_maintenance"],
    ]);
    expect((await atc.get(endpoint).query({ runwayId: runway.id }).expect(200)).body.tables[0].rows)
      .toEqual([body.tables[0].rows[1]]);
    await command("record-departure").expect(200);
    const completed = await atc.get(`${airportPath()}/reports/movements`).query({ runwayId: runway.id }).expect(200);
    expect(completed.body.tables[0].rows).toEqual([
      ["TST201", "Departure", "TST-ARR", "Test Operator", "10/28", "2030-01-07 08:16:00"],
    ]);
  });

  it("groups peak traffic by Airport hour, weekday and Bengali season across midnight", async () => {
    const { body: runway } = await configure("runways", { designator: "09/27", status: "open" }).expect(201);
    await admin.put(`${airportPath()}/operating-hours`).set("Origin", ORIGIN).send({
      windows: Array.from({ length: 7 }, (_, day) => ({ weekday: day + 1, opensAt: "00:00", closesAt: "23:59" })),
    }).expect(200);
    const completeArrival = async (flightNumber: string) => {
      const { body: arrival } = await requestLanding({ flightNumber }).expect(201);
      await atc.post(`${path()}/${arrival.id}/clear-to-land`).set("Origin", ORIGIN)
        .send({ runwayId: runway.id }).expect(200);
      await atc.post(`${path()}/${arrival.id}/record-landing`).set("Origin", ORIGIN).expect(200);
    };
    now = new Date("2030-03-31T17:58:00Z");
    await completeArrival("TST101"); // Sunday 23:58, Spring.
    now = new Date("2030-03-31T18:05:00Z");
    await completeArrival("TST102"); // Monday 00:05, Summer.
    const endpoint = `${airportPath()}/reports/peak-traffic`;
    const { body } = await atc.get(endpoint).query({ from: "2030-04-01", to: "2030-04-01" }).expect(200);
    expect(body.tables.map((table: { rows: unknown[][] }) => table.rows)).toEqual([
      [["00:00", 1]], [["Monday", 1]], [["Summer", 1]],
    ]);
    const all = (await atc.get(endpoint).expect(200)).body;
    expect(all.tables[2].rows).toEqual([["Summer", 1], ["Spring", 1]]);
  });

  it("exports all five operations reports to CSV, Excel and PDF for Management", async () => {
    await recordInvoiceLanding(true);
    const email = testEmail("report-management");
    await configure("members", { name: "Report Management", email, password: PASSWORD, role: "management" }).expect(201);
    const management = await signIn(app, email);
    const finance = await invoiceFinance();
    const reports = `${airportPath()}/reports`;
    const options = await management.get(`${reports}/options`).expect(200);
    expect(options.body).toMatchObject({
      operators: [{ id: operator.id, name: "Test Operator" }],
      runways: [{ designator: "09/27" }],
    });
    await finance.get(`${reports}/movements`).expect(403);
    await finance.get(`${reports}/movements`).query({ format: "csv" }).expect(403);
    const cases = [
      ["live-queue", "Delay reason"],
      ["holding", "Average minutes"],
      ["movements", "2030-01-07 08:10:00"],
      ["clearances", "runway_closed"],
      ["peak-traffic", "Winter"],
    ];
    for (const [kind, value] of cases) {
      const url = `${reports}/${kind}`;
      const csv = await management.get(url).query({ format: "csv", from: "2030-01-07", to: "2030-01-07" })
        .expect(200).expect("Content-Type", /text\/csv/).expect("Content-Disposition", `attachment; filename="${kind}.csv"`);
      expect(csv.text).toContain(value);
      if (kind === "movements") {
        const empty = await management.get(url).query({ format: "csv", to: "2030-01-06" }).expect(200);
        expect(empty.text).not.toContain("TST101");
      }
      for (const [format, media, magic] of [
        ["xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "504b0304"],
        ["pdf", "application/pdf", "255044462d"],
      ]) {
        const file = await management.get(url).query({ format, from: "2030-01-07" })
          .buffer(true).parse((response, callback) => {
            const chunks: Buffer[] = [];
            response.on("data", (chunk: Buffer) => chunks.push(chunk));
            response.on("end", () => callback(null, Buffer.concat(chunks)));
          }).expect(200).expect("Content-Type", media!).expect("Content-Disposition", `attachment; filename="${kind}.${format}"`);
        expect((file.body as Buffer).toString("hex").startsWith(magic!)).toBe(true);
      }
    }
  });

  it("records a landing and shows pending pricing when its Tariff is missing", async () => {
    const finance = await invoiceFinance();
    const arrival = await recordInvoiceLanding();
    const { body } = await finance.get(`${airportPath()}/invoices`).expect(200);
    expect(body).toMatchObject([{ movementId: arrival.id, status: "pending_pricing", currency: "BDT" }]);
    const { body: tariff } = await configure("tariff-versions", {
      effectiveFrom: "2030-01-01", approvedById: atcMember.userId,
      rules: [{ chargeType: "Landing charge", basis: "per1000KgMtow", rateMinor: 1000 }],
    }).expect(201);
    await expect.poll(async () => (await finance.get(`${airportPath()}/invoices`).expect(200)).body, {
      timeout: 12000,
    }).toMatchObject([{
      id: body[0].id, movementId: arrival.id, status: "draft", tariffVersionId: tariff.id,
      pricing: {
        lines: [{ type: "Landing charge", basis: "per1000KgMtow", quantity: 20, rate: { minorUnitsBdt: 1000 }, amountMinor: 20000 }],
        subtotalMinor: 20000, vatMinor: 3000, totalMinor: 23000,
      },
    }]);
    await admin.patch(`${airportPath()}/tariff-versions/${tariff.id}`).set("Origin", ORIGIN)
      .send({ approvedById: atcMember.userId, rules: [{ chargeType: "Landing charge", basis: "flat", rateMinor: 10 }] })
      .expect(409);
    await atc.get(`${airportPath()}/invoices`).expect(403);
    const other = await createAirport(superAdmin);
    await finance.get(`/airports/${other.id}/invoices`).expect(404);
  }, 20000);

  it("prices landing, holding, priority and emergency against the version in force at landing", async () => {
    const finance = await invoiceFinance();
    const { body: applicable } = await configure("tariff-versions", {
      effectiveFrom: "2030-01-01", approvedById: atcMember.userId,
      rules: [
        { chargeType: "Landing charge", basis: "per1000KgMtow", rateMinor: 1000 },
        { chargeType: "Holding charge", basis: "perMinute", time: "holding", rateMinor: 500 },
        { chargeType: "Priority charge", basis: "flat", rateMinor: 2000, conditions: { priority: true } },
        { chargeType: "Emergency charge", basis: "flat", rateMinor: 3000, conditions: { emergency: true } },
      ],
    }).expect(201);
    await configure("tariff-versions", {
      effectiveFrom: "2030-02-01", approvedById: atcMember.userId,
      rules: [{ chargeType: "Landing charge", basis: "flat", rateMinor: 1 }],
    }).expect(201);
    await recordInvoiceLanding(true);
    await expect.poll(async () => (await finance.get(`${airportPath()}/invoices`).expect(200)).body, {
      timeout: 10000,
    }).toMatchObject([{
      tariffVersionId: applicable.id, pricing: { lines: [
        { type: "Landing charge", quantity: 20, amountMinor: 20000 },
        { type: "Holding charge", quantity: 10, amountMinor: 5000 },
        { type: "Priority charge", amountMinor: 2000 },
        { type: "Emergency charge", amountMinor: 3000 },
      ], subtotalMinor: 30000, vatMinor: 4500, totalMinor: 34500 },
    }]);
  }, 20000);

  it("catches up USD draft pricing after API restart when Finance enters an Exchange rate", async () => {
    const email = testEmail("usd-invoice-finance");
    const finance = await invoiceFinance(email);
    await admin.patch(`${airportPath()}/operators/${operator.id}`).set("Origin", ORIGIN)
      .send({ billingCurrency: "USD" }).expect(200);
    await configure("tariff-versions", {
      effectiveFrom: "2030-01-01", approvedById: atcMember.userId,
      rules: [{ chargeType: "Landing charge", basis: "flat", rateMinor: 20000 }],
    }).expect(201);
    const arrival = await recordInvoiceLanding();
    const invoices = `${airportPath()}/invoices`;
    expect((await finance.get(invoices).expect(200)).body).toMatchObject([{
      movementId: arrival.id, status: "pending_pricing", currency: "USD", pricing: null,
    }]);

    await app.close();
    app = await bootApp([], (builder) => builder.overrideProvider(ConfigurationClock).useValue({ now: () => now }));
    superAdmin = await signInAsNewSuperAdmin(app);
    const restoredFinance = await signIn(app, email);
    await restoredFinance.post(`${airportPath()}/exchange-rates`).set("Origin", ORIGIN)
      .send({ effectiveDate: "2000-01-01", bdtPerUsd: "100" }).expect(201);
    await expect.poll(async () => (await restoredFinance.get(invoices).expect(200)).body, {
      timeout: 12000,
    }).toMatchObject([{
      movementId: arrival.id, status: "draft", currency: "USD", bdtPerUsd: "100",
      pricing: { lines: [{ amountMinor: 200 }], vatMinor: 30, totalMinor: 230 },
    }]);
  }, 24000);

  it("lets Finance reprice a draft using corrected passenger counts", async () => {
    const finance = await invoiceFinance();
    await configure("tariff-versions", {
      effectiveFrom: "2030-01-01", approvedById: atcMember.userId,
      rules: [{ chargeType: "Passenger charge", basis: "perPassenger", rateMinor: 100 }],
    }).expect(201);
    const arrival = await recordInvoiceLanding();
    const invoices = `${airportPath()}/invoices`;
    const list = async () => (await finance.get(invoices).expect(200)).body;
    await expect.poll(list, { timeout: 10000 }).toMatchObject([{ status: "draft", pricing: { totalMinor: 5980 } }]);
    const [draft] = await list();
    await atc.post(`${airportPath()}/movements/${arrival.id}/corrections`).set("Origin", ORIGIN)
      .send({ field: "passengers", newValue: 60, reason: "Verified manifest" }).expect(200);
    const reprice = `${invoices}/${draft.id}/reprice`;
    await atc.post(reprice).set("Origin", ORIGIN).expect(403);
    await finance.post(reprice).set("Origin", ORIGIN).expect(200);
    expect(await list()).toMatchObject([{ id: draft.id, pricing: {
      lines: [{ quantity: 60, amountMinor: 6000 }], subtotalMinor: 6000, vatMinor: 900, totalMinor: 6900,
    } }]);
  }, 20000);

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
      holdingMinutes: 0,
      requestedAt: now.toISOString(),
      priority: false,
      emergency: false,
      latestEntry: {
        state: "landing_requested", sequence: 1, actorId: atcMember.userId, occurredAt: now.toISOString(),
        runway: null, stand: null, delayReason: null,
      },
    });
  });

  it("adds and removes a manual draft line with a reason and adjusts VAT", async () => {
    const finance = await invoiceFinance();
    await configure("tariff-versions", {
      effectiveFrom: "2030-01-01", approvedById: atcMember.userId,
      rules: [{ chargeType: "Landing charge", basis: "flat", rateMinor: 10000 }],
    }).expect(201);
    await recordInvoiceLanding();
    const invoices = `${airportPath()}/invoices`;
    const list = async () => (await finance.get(invoices).expect(200)).body;
    await expect.poll(list, { timeout: 10000 }).toMatchObject([{ status: "draft" }]);
    const [draft] = await list();
    const path = `${invoices}/${draft.id}/manual-lines`;
    const input = { description: "Additional handling", rateMinor: 2000, reason: "Approved handling" };
    await admin.post(path).set("Origin", ORIGIN).send(input).expect(403);
    await finance.post(path).set("Origin", ORIGIN).send({ ...input, reason: "" }).expect(400);
    const { body: line } = await finance.post(path).set("Origin", ORIGIN).send(input).expect(201);
    expect(await list()).toMatchObject([{
      pricing: { subtotalMinor: 12000, vatMinor: 1800, totalMinor: 13800 },
      manualLines: [{ ...input, id: line.id, amountMinor: 2000 }],
    }]);
    const remove = `${path}/${line.id}/remove`;
    await atc.post(remove).set("Origin", ORIGIN).send({ reason: "Duplicate handling" }).expect(403);
    await finance.post(remove).set("Origin", ORIGIN).send({ reason: "Duplicate handling" }).expect(200);
    expect(await list()).toMatchObject([{
      pricing: { subtotalMinor: 10000, vatMinor: 1500, totalMinor: 11500 },
      manualLines: [{ id: line.id, removed: { reason: "Duplicate handling" } }],
    }]);
  }, 20000);

  it("issues concurrent drafts with gap-free per-Airport Invoice numbers", async () => {
    const finance = await invoiceFinance();
    await configure("tariff-versions", {
      effectiveFrom: "2030-01-01", approvedById: atcMember.userId,
      rules: [{ chargeType: "Landing charge", basis: "flat", rateMinor: 10000 }],
    }).expect(201);
    const firstArrival = await recordInvoiceLanding();
    const secondArrival = await recordInvoiceLanding(false, "TST102", "10/28");
    const invoices = `${airportPath()}/invoices`;
    const list = async () => (await finance.get(invoices).expect(200)).body;
    await expect.poll(async () => (await list()).filter((invoice: { status: string }) => invoice.status === "draft").length,
      { timeout: 10000 }).toBe(2);
    const drafts = await list();
    const byMovement = new Map(drafts.map((invoice: { movementId: string }) => [invoice.movementId, invoice]));
    const first = byMovement.get(firstArrival.id) as { id: string };
    const second = byMovement.get(secondArrival.id) as { id: string };

    const issued = await Promise.all([first, second].map((invoice) =>
      finance.post(`${invoices}/${invoice.id}/issue`).set("Origin", ORIGIN).expect(200)));

    expect(issued.map(({ body }) => body.invoiceNumber).sort()).toEqual([1, 2]);
    expect(issued.map(({ body }) => body.status)).toEqual(["issued", "issued"]);

    const other = await createAirport(superAdmin);
    const otherPath = `/airports/${other.id}`;
    const otherAdminEmail = testEmail("other-numbering-admin");
    await addAirportAdmin(superAdmin, other.id, otherAdminEmail);
    const otherAdmin = await signIn(app, otherAdminEmail);
    const configureOther = (resource: string, input: object) =>
      otherAdmin.post(`${otherPath}/${resource}`).set("Origin", ORIGIN).send(input);
    const otherAtcEmail = testEmail("other-numbering-atc");
    const { body: otherAtcMember } = await configureOther("members", {
      name: "Other ATC", email: otherAtcEmail, password: PASSWORD, role: "atc",
    }).expect(201);
    const otherAtc = await signIn(app, otherAtcEmail);
    const { body: otherOperator } = await configureOther("operators", {
      name: "Other Operator", icaoCode: "QAO", type: "domestic", billingContact: "other@example.test",
    }).expect(201);
    const { body: otherAircraft } = await configureOther("aircraft", {
      registration: "TST-OTHER", aircraftTypeId, operatorId: otherOperator.id,
    }).expect(201);
    const { body: otherRunway } = await configureOther("runways", { designator: "09/27", status: "open" }).expect(201);
    await configureOther("tariff-versions", {
      effectiveFrom: "2030-01-01", approvedById: otherAtcMember.userId,
      rules: [{ chargeType: "Landing charge", basis: "flat", rateMinor: 10000 }],
    }).expect(201);
    await otherAdmin.put(`${otherPath}/operating-hours`).set("Origin", ORIGIN)
      .send({ windows: [{ weekday: 1, opensAt: "08:00", closesAt: "09:00" }] }).expect(200);
    const { body: otherArrival } = await otherAtc.post(`${otherPath}/arrivals/request-landing`).set("Origin", ORIGIN)
      .send({ flightNumber: "TST999", aircraftId: otherAircraft.id, operatorId: otherOperator.id,
        route: "domestic", traffic: "passenger", passengers: 52 }).expect(201);
    await otherAtc.post(`${otherPath}/arrivals/${otherArrival.id}/clear-to-land`).set("Origin", ORIGIN)
      .send({ runwayId: otherRunway.id }).expect(200);
    await otherAtc.post(`${otherPath}/arrivals/${otherArrival.id}/record-landing`).set("Origin", ORIGIN).expect(200);
    const otherFinanceEmail = testEmail("other-numbering-finance");
    await configureOther("members", {
      name: "Other Finance", email: otherFinanceEmail, password: PASSWORD, role: "finance",
    }).expect(201);
    const otherFinance = await signIn(app, otherFinanceEmail);
    const otherInvoices = `${otherPath}/invoices`;
    await expect.poll(async () => (await otherFinance.get(otherInvoices).expect(200)).body[0]?.status,
      { timeout: 10000 }).toBe("draft");
    const [otherDraft] = (await otherFinance.get(otherInvoices).expect(200)).body;
    const otherIssued = await otherFinance.post(`${otherInvoices}/${otherDraft.id}/issue`).set("Origin", ORIGIN).expect(200);
    expect(otherIssued.body.invoiceNumber).toBe(1);
  }, 25000);

  it("requires an issue-date Exchange rate without consuming a number", async () => {
    const finance = await invoiceFinance();
    await admin.patch(`${airportPath()}/operators/${operator.id}`).set("Origin", ORIGIN)
      .send({ billingCurrency: "USD" }).expect(200);
    await configure("tariff-versions", {
      effectiveFrom: "2030-01-01", approvedById: atcMember.userId,
      rules: [{ chargeType: "Landing charge", basis: "flat", rateMinor: 10000 }],
    }).expect(201);
    const usdArrival = await recordInvoiceLanding();
    const invoices = `${airportPath()}/invoices`;
    const list = async () => (await finance.get(invoices).expect(200)).body;
    await expect.poll(async () => (await list()).length, { timeout: 10000 }).toBe(1);
    const [usdDraft] = await list();
    const rejected = await finance.post(`${invoices}/${usdDraft.id}/issue`).set("Origin", ORIGIN).expect(409);
    expect(rejected.body.message).toContain("No Exchange rate covers issue date");
    expect(usdDraft).toMatchObject({ movementId: usdArrival.id, status: "pending_pricing" });

    const { body: localOperator } = await configure("operators", {
      name: "Local Operator", icaoCode: "QAL", type: "domestic", billingContact: "local@example.test",
    }).expect(201);
    const { body: localAircraft } = await configure("aircraft", {
      registration: "TST-BDT", aircraftTypeId, operatorId: localOperator.id,
    }).expect(201);
    const bdtArrival = await recordInvoiceLanding(false, "TST102", "10/28", {
      operatorId: localOperator.id, aircraftId: localAircraft.id,
    });
    await expect.poll(async () => (await list()).find((invoice: { movementId: string }) =>
      invoice.movementId === bdtArrival.id)?.status, { timeout: 10000 }).toBe("draft");
    const bdtDraft = (await list()).find((invoice: { movementId: string }) => invoice.movementId === bdtArrival.id);
    const issued = await finance.post(`${invoices}/${bdtDraft.id}/issue`).set("Origin", ORIGIN).expect(200);
    expect(issued.body).toMatchObject({ status: "issued", invoiceNumber: 1 });
  }, 25000);

  it("snapshots the issue-date Exchange rate, locks the Invoice and serves a detailed PDF", async () => {
    const finance = await invoiceFinance();
    await admin.patch(`${airportPath()}/operators/${operator.id}`).set("Origin", ORIGIN)
      .send({ billingCurrency: "USD" }).expect(200);
    const { body: tariff } = await configure("tariff-versions", {
      effectiveFrom: "2030-01-01", approvedById: atcMember.userId,
      rules: [{ chargeType: "Landing charge", basis: "flat", rateMinor: 20000 }],
    }).expect(201);
    await finance.post(`${airportPath()}/exchange-rates`).set("Origin", ORIGIN)
      .send({ effectiveDate: "2000-01-01", bdtPerUsd: "100" }).expect(201);
    const arrival = await recordInvoiceLanding();
    const invoices = `${airportPath()}/invoices`;
    const list = async () => (await finance.get(invoices).expect(200)).body;
    await expect.poll(async () => (await list())[0]?.status, { timeout: 10000 }).toBe("draft");
    const [draft] = await list();
    const manual = await finance.post(`${invoices}/${draft.id}/manual-lines`).set("Origin", ORIGIN)
      .send({ description: "Additional handling", rateMinor: 2000, reason: "Approved handling" }).expect(201);
    await finance.post(`${airportPath()}/exchange-rates`).set("Origin", ORIGIN)
      .send({ effectiveDate: "2000-01-01", bdtPerUsd: "125" }).expect(201);

    await atc.post(`${invoices}/${draft.id}/issue`).set("Origin", ORIGIN).expect(403);
    const { body: issued } = await finance.post(`${invoices}/${draft.id}/issue`).set("Origin", ORIGIN).expect(200);
    expect(issued).toMatchObject({
      id: draft.id, movementId: arrival.id, status: "issued", invoiceNumber: 1, currency: "USD",
      mtowKg: 20000, tariffVersionId: tariff.id, bdtPerUsd: "125", exchangeRateEffectiveDate: "2000-01-01",
      pricing: { lines: [{ type: "Landing charge", baseAmountMinor: 20000, amountMinor: 160 }],
        subtotalMinor: 176, vatMinor: 26, totalMinor: 202 },
      manualLines: [{ id: manual.body.id, amountMinor: 16 }],
    });
    expect(issued.issuedAt).toEqual(expect.any(String));
    await finance.post(`${invoices}/${draft.id}/issue`).set("Origin", ORIGIN).expect(409);
    await finance.post(`${invoices}/${draft.id}/reprice`).set("Origin", ORIGIN).expect(409);
    await finance.post(`${invoices}/${draft.id}/manual-lines`).set("Origin", ORIGIN)
      .send({ description: "Late change", rateMinor: 100, reason: "After issue" }).expect(409);
    await finance.post(`${invoices}/${draft.id}/manual-lines/${manual.body.id}/remove`).set("Origin", ORIGIN)
      .send({ reason: "After issue" }).expect(409);
    await atc.get(`${invoices}/${draft.id}/pdf`).expect(403);
    const otherAirport = await createAirport(superAdmin);
    await finance.get(`/airports/${otherAirport.id}/invoices/${draft.id}/pdf`).expect(404);

    const pdfResponse = await finance.get(`${invoices}/${draft.id}/pdf`).buffer(true).parse((response, callback) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("end", () => callback(null, Buffer.concat(chunks)));
    }).expect(200);
    const pdf = pdfResponse.body as Buffer;
    expect(pdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    const pdfText = [...pdf.toString("latin1").matchAll(/<([0-9a-f]+)>/gi)]
      .map(([, hex]) => Buffer.from(hex!, "hex").toString("latin1")).join("");
    expect(pdfText).toContain("Additional handling");
    expect(pdfText).toContain("VAT (15.00%)");
    expect(pdfText).toContain("125 BDT per USD");
    expect(pdfText).toContain("USD 2.02");
    expect(pdfResponse.headers["content-disposition"]).toContain("invoice-1.pdf");
  }, 25000);

  it("records partial payments in the issued Invoice's currency", async () => {
    const finance = await invoiceFinance();
    const invoice = await issueArrivalInvoice(finance);
    const path = `${airportPath()}/invoices/${invoice.id}/payments`;

    const first = await finance.post(path).set("Origin", ORIGIN)
      .send({ amountMinor: 3000, method: "Bank transfer", reference: "TEST-TRANSFER-1", idempotencyKey: randomUUID() }).expect(201);
    expect(first.body).toMatchObject({
      invoiceId: invoice.id, currency: "BDT", amountMinor: 3000,
      method: "Bank transfer", reference: "TEST-TRANSFER-1",
    });
    const second = await finance.post(path).set("Origin", ORIGIN)
      .send({ amountMinor: 8500, method: "Bank transfer", reference: "TEST-TRANSFER-2", idempotencyKey: randomUUID() }).expect(201);
    expect(second.body.id).not.toBe(first.body.id);
  });

  it("refuses overpayment after Credit Notes and concurrent payments", async () => {
    const finance = await invoiceFinance();
    const invoice = await issueArrivalInvoice(finance);
    const path = `${airportPath()}/invoices/${invoice.id}`;
    await finance.post(`${path}/credit-notes`).set("Origin", ORIGIN)
      .send({ mode: "amount", amountMinor: 1500, reason: "Reverse part of the charge", idempotencyKey: randomUUID() }).expect(201);

    const pay = (amountMinor: number, reference: string) => finance.post(`${path}/payments`).set("Origin", ORIGIN)
      .send({ amountMinor, method: "Bank transfer", reference, idempotencyKey: randomUUID() });
    const outcomes = await Promise.all([pay(8000, "TEST-A"), pay(8000, "TEST-B")]);
    expect(outcomes.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(outcomes.find(({ status }) => status === 409)?.body.message).toContain("outstanding balance");
    await pay(2000, "TEST-C").expect(201);
    await pay(1, "TEST-D").expect(409);
  });

  it("shows credit owed after a payment and totals the Operator's balances by currency", async () => {
    const finance = await invoiceFinance();
    const invoices = `${airportPath()}/invoices`;
    const first = await issueArrivalInvoice(finance);
    const pay = (id: string, amountMinor: number, reference: string) =>
      finance.post(`${invoices}/${id}/payments`).set("Origin", ORIGIN)
        .send({ amountMinor, method: "Bank transfer", reference, idempotencyKey: randomUUID() }).expect(201);
    async function issueAnother(flightNumber: string, runway: string) {
      const movement = await recordInvoiceLanding(false, flightNumber, runway);
      const find = async () => (await finance.get(invoices).expect(200)).body
        .find((invoice: { movementId: string }) => invoice.movementId === movement.id);
      await expect.poll(async () => (await find())?.status, { timeout: 10000 }).toBe("draft");
      const draft = await find();
      return (await finance.post(`${invoices}/${draft.id}/issue`).set("Origin", ORIGIN).expect(200)).body;
    }

    await pay(first.id, 9500, "TEST-FIRST");
    await finance.post(`${invoices}/${first.id}/credit-notes`).set("Origin", ORIGIN)
      .send({ mode: "amount", amountMinor: 5000, reason: "Reverse part of the charge after payment", idempotencyKey: randomUUID() }).expect(201);

    const second = await issueAnother("TST102", "10/28");
    await pay(second.id, 11000, "TEST-SECOND");
    await admin.patch(`${airportPath()}/operators/${operator.id}`).set("Origin", ORIGIN)
      .send({ billingCurrency: "USD" }).expect(200);
    await finance.post(`${airportPath()}/exchange-rates`).set("Origin", ORIGIN)
      .send({ effectiveDate: "2000-01-01", bdtPerUsd: "100" }).expect(201);
    const third = await issueAnother("TST103", "11/29");
    expect((await pay(third.id, 15, "TEST-USD")).body.currency).toBe("USD");

    const { body } = await finance.get(`${invoices}/balances`).expect(200);
    expect(body.invoices).toHaveLength(3);
    expect(body.invoices).toEqual(expect.arrayContaining([
      { invoiceId: first.id, currency: "BDT", balanceMinor: -3000 },
      { invoiceId: second.id, currency: "BDT", balanceMinor: 500 },
      { invoiceId: third.id, currency: "USD", balanceMinor: 100 },
    ]));
    expect(body.operators).toEqual([
      { operatorId: operator.id, operatorName: operator.name, currency: "BDT", balanceMinor: "-2500" },
      { operatorId: operator.id, operatorName: operator.name, currency: "USD", balanceMinor: "100" },
    ]);
  });

  it("restricts payment recording and balances to issued Invoices and Finance at the active Airport", async () => {
    const finance = await invoiceFinance();
    const draft = await draftArrivalInvoice(finance);
    const invoices = `${airportPath()}/invoices`;
    const path = `${invoices}/${draft.id}/payments`;
    const input = { amountMinor: 100, method: "Cash", reference: "TEST-RECEIPT", idempotencyKey: randomUUID() };
    const refused = await finance.post(path).set("Origin", ORIGIN).send(input).expect(409);
    expect(refused.body.message).toContain("Only issued Invoices");
    expect((await finance.get(`${invoices}/balances`).expect(200)).body).toEqual({ invoices: [], operators: [] });
    await finance.post(`${invoices}/${draft.id}/issue`).set("Origin", ORIGIN).expect(200);
    await finance.post(path).set("Origin", ORIGIN).send({ ...input, currency: "USD" }).expect(400);
    await finance.post(path).set("Origin", ORIGIN).send({ ...input, amountMinor: 0 }).expect(400);
    await finance.post(path).set("Origin", ORIGIN).send({ ...input, reference: " " }).expect(400);
    await atc.post(path).set("Origin", ORIGIN).send(input).expect(403);
    await atc.get(`${invoices}/balances`).expect(403);
    await finance.post(path).set("Origin", ORIGIN).send(input).expect(201);

    await setupAirport();
    const otherFinance = await invoiceFinance();
    const otherInvoices = `${airportPath()}/invoices`;
    await otherFinance.get(`${invoices}/balances`).expect(404);
    await otherFinance.post(`${otherInvoices}/${draft.id}/payments`).set("Origin", ORIGIN).send(input).expect(404);
    expect((await otherFinance.get(`${otherInvoices}/balances`).expect(200)).body).toEqual({ invoices: [], operators: [] });
  });

  it("issues a full Credit Note against an issued Invoice", async () => {
    const finance = await invoiceFinance();
    const invoice = await issueArrivalInvoice(finance);

    const { body: creditNote } = await finance.post(`${airportPath()}/invoices/${invoice.id}/credit-notes`)
      .set("Origin", ORIGIN)
      .send({ mode: "full", reason: "Reverse incorrect charges", idempotencyKey: randomUUID() })
      .expect(201);

    expect(creditNote).toMatchObject({
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      creditNoteNumber: 1,
      currency: "BDT",
      amountMinor: 11500,
      reason: "Reverse incorrect charges",
      issuedAt: expect.any(String),
    });
  }, 25000);

  it("accepts a partial amount, refuses concurrent over-credit, and leaves no number gap", async () => {
    const finance = await invoiceFinance();
    const invoice = await issueArrivalInvoice(finance);
    const notePath = `${airportPath()}/invoices/${invoice.id}/credit-notes`;
    const credit = (amountMinor: number) => finance.post(notePath).set("Origin", ORIGIN)
      .send({ mode: "amount", amountMinor, reason: "Partial reversal", idempotencyKey: randomUUID() });
    const outcomes = await Promise.all([credit(8000), credit(8000)]);
    expect(outcomes.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(outcomes.find(({ status }) => status === 201)?.body).toMatchObject({ creditNoteNumber: 1, amountMinor: 8000 });
    expect(outcomes.find(({ status }) => status === 409)?.body.message).toContain("remaining amount");

    const { body } = await credit(3500).expect(201);
    expect(body).toMatchObject({ creditNoteNumber: 2, amountMinor: 3500 });
    await credit(1).expect(409);
    expect((await finance.get(`${airportPath()}/invoices`).expect(200)).body).toEqual([invoice]);
  }, 25000);

  it("credits an issued USD charge line at its billed amount and refuses to credit it twice", async () => {
    const finance = await invoiceFinance();
    await admin.patch(`${airportPath()}/operators/${operator.id}`).set("Origin", ORIGIN)
      .send({ billingCurrency: "USD" }).expect(200);
    await finance.post(`${airportPath()}/exchange-rates`).set("Origin", ORIGIN)
      .send({ effectiveDate: "2000-01-01", bdtPerUsd: "100" }).expect(201);
    const invoice = await issueArrivalInvoice(finance);
    const notePath = `${airportPath()}/invoices/${invoice.id}/credit-notes`;

    const creditLines = (lineKeys: string[]) => finance.post(notePath).set("Origin", ORIGIN)
      .send({ mode: "lines", lineKeys, reason: "Reverse Landing charge", idempotencyKey: randomUUID() });
    await creditLines(["tariff:0", "tariff:0"]).expect(400);
    await creditLines(["tariff:4"]).expect(400);
    const { body } = await creditLines(["tariff:0"]).expect(201);
    expect(body).toMatchObject({ creditNoteNumber: 1, currency: "USD", amountMinor: 100, lineKeys: ["tariff:0"] });
    const repeated = await creditLines(["tariff:0"]).expect(409);
    expect(repeated.body.message).toContain("already credited");

    const final = await finance.post(notePath).set("Origin", ORIGIN)
      .send({ mode: "full", reason: "Reverse the remaining value", idempotencyKey: randomUUID() }).expect(201);
    expect(final.body).toMatchObject({ creditNoteNumber: 2, currency: "USD", amountMinor: 15 });
  }, 25000);

  it("makes an immutable Credit Note available as a PDF that references its Invoice", async () => {
    const finance = await invoiceFinance();
    const draft = await draftArrivalInvoice(finance);
    const invoicePath = `${airportPath()}/invoices/${draft.id}`;
    const notePath = `${invoicePath}/credit-notes`;
    const input = { mode: "full", reason: "Incorrect billing", idempotencyKey: randomUUID() };

    const draftRefusal = await finance.post(notePath).set("Origin", ORIGIN).send(input).expect(409);
    expect(draftRefusal.body.message).toContain("Only issued Invoices");
    await finance.post(`${invoicePath}/issue`).set("Origin", ORIGIN).expect(200);
    await finance.post(notePath).set("Origin", ORIGIN).send({ ...input, reason: "  " }).expect(400);
    await atc.post(notePath).set("Origin", ORIGIN).send(input).expect(403);
    const { body: note } = await finance.post(notePath).set("Origin", ORIGIN).send(input).expect(201);
    const resource = `${notePath}/${note.id}`;

    await finance.patch(resource).set("Origin", ORIGIN).send({ reason: "Edited reason" }).expect(404);
    await finance.delete(resource).set("Origin", ORIGIN).expect(404);
    expect((await finance.get(notePath).expect(200)).body).toEqual([note]);
    await atc.get(`${resource}/pdf`).expect(403);
    const pdf = await finance.get(`${resource}/pdf`).buffer(true).parse((response, callback) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("end", () => callback(null, Buffer.concat(chunks)));
    }).expect("Content-Type", /application\/pdf/).expect(200);
    expect(pdf.headers["content-disposition"]).toContain("credit-note-1.pdf");
    const bytes: Buffer = pdf.body;
    expect(bytes.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    const text = [...bytes.toString("latin1").matchAll(/<([0-9a-f]+)>/gi)]
      .map(([, hex]) => Buffer.from(hex!, "hex").toString("latin1")).join("");
    expect(text).toContain("Credit Note 1");
    expect(text).toContain("Invoice 1");
    expect(text).toContain("Incorrect billing");
    expect(text).toContain("BDT 115.00");
  }, 25000);

  it("numbers Credit Notes independently in each Airport and hides cross-Airport records", async () => {
    const finance = await invoiceFinance();
    const invoice = await issueArrivalInvoice(finance);
    const firstPath = `${airportPath()}/invoices/${invoice.id}/credit-notes`;
    const input = { mode: "full", reason: "Reverse incorrect charges", idempotencyKey: randomUUID() };
    const first = await finance.post(firstPath).set("Origin", ORIGIN).send(input).expect(201);

    await setupAirport();
    const otherFinance = await invoiceFinance();
    const otherInvoice = await issueArrivalInvoice(otherFinance);
    const otherPath = `${airportPath()}/invoices/${otherInvoice.id}/credit-notes`;
    const foreignInvoice = `${airportPath()}/invoices/${invoice.id}/credit-notes`;
    await otherFinance.get(firstPath).expect(404);
    await otherFinance.post(foreignInvoice).set("Origin", ORIGIN).send(input).expect(404);
    await otherFinance.get(`${otherPath}/${first.body.id}/pdf`).expect(404);
    const second = await otherFinance.post(otherPath).set("Origin", ORIGIN).send(input).expect(201);
    expect([first.body.creditNoteNumber, second.body.creditNoteNumber]).toEqual([1, 1]);
  }, 30000);

  it("filters Invoices by status, Operator and Airport-local date", async () => {
    const finance = await invoiceFinance();
    await configure("tariff-versions", {
      effectiveFrom: "2030-01-01", approvedById: atcMember.userId,
      rules: [{ chargeType: "Landing charge", basis: "flat", rateMinor: 10000 }],
    }).expect(201);
    const firstArrival = await recordInvoiceLanding();
    const invoices = `${airportPath()}/invoices`;
    const list = async () => (await finance.get(invoices).expect(200)).body;
    await expect.poll(async () => (await list())[0]?.status, { timeout: 10000 }).toBe("draft");
    const [firstDraft] = await list();
    await finance.post(`${invoices}/${firstDraft.id}/issue`).set("Origin", ORIGIN).expect(200);

    const { body: secondOperator } = await configure("operators", {
      name: "Second Operator", icaoCode: "QAS", type: "domestic", billingContact: "second@example.test",
    }).expect(201);
    const { body: secondAircraft } = await configure("aircraft", {
      registration: "TST-SECOND", aircraftTypeId, operatorId: secondOperator.id,
    }).expect(201);
    now = new Date("2030-01-14T02:00:00.000Z");
    const secondArrival = await recordInvoiceLanding(false, "TST102", "10/28", {
      operatorId: secondOperator.id, aircraftId: secondAircraft.id,
    });
    await expect.poll(async () => (await list()).find((invoice: { movementId: string }) =>
      invoice.movementId === secondArrival.id)?.status, { timeout: 10000 }).toBe("draft");

    expect(await finance.get(`${invoices}?status=issued`).then(({ body }) => body.map((invoice: { movementId: string }) =>
      invoice.movementId))).toEqual([firstArrival.id]);
    expect(await finance.get(`${invoices}?status=draft&operatorId=${secondOperator.id}&from=2030-01-14&to=2030-01-14`)
      .then(({ body }) => body.map((invoice: { movementId: string }) => invoice.movementId))).toEqual([secondArrival.id]);
    expect(await finance.get(`${invoices}?from=2030-01-07&to=2030-01-07`)
      .then(({ body }) => body.map((invoice: { movementId: string }) => invoice.movementId))).toEqual([firstArrival.id]);
    await finance.get(`${invoices}?from=2030-01-08&to=2030-01-07`).expect(400);
  }, 25000);

  it("corrects a Movement detail with an ordered, attributable history", async () => {
    const { body: arrival } = await requestLanding().expect(201);
    const historyPath = `${airportPath()}/movements/${arrival.id}/history`;
    const correct = (newValue: number) => atc.post(`${airportPath()}/movements/${arrival.id}/corrections`)
      .set("Origin", ORIGIN).send({ field: "passengers", newValue, reason: `Verified count ${newValue}` });

    now = new Date("2030-01-07T02:01:00.000Z");
    await correct(58).expect(200);
    now = new Date("2030-01-07T02:02:00.000Z");
    const { body: secondCorrection } = await correct(60).expect(200);

    expect(secondCorrection).toMatchObject({
      movementId: arrival.id,
      direction: "arrival",
      flightNumber: "TST101",
      passengers: 60,
      cargoKg: null,
      events: [
        { type: "state", state: "landing_requested", sequence: 1, actorId: atcMember.userId, occurredAt: "2030-01-07T02:00:00.000Z" },
        {
          type: "correction", field: "passengers", oldValue: 52, newValue: 58, reason: "Verified count 58",
          sequence: 2, actorId: atcMember.userId, occurredAt: "2030-01-07T02:01:00.000Z",
        },
        {
          type: "correction", field: "passengers", oldValue: 58, newValue: 60, reason: "Verified count 60",
          sequence: 3, actorId: atcMember.userId, occurredAt: "2030-01-07T02:02:00.000Z",
        },
      ],
    });
    expect((await atc.get(path()).expect(200)).body[0]).toMatchObject({ passengers: 60, cargoKg: null });
    expect((await admin.get(historyPath).expect(200)).body).toEqual(secondCorrection);
    expect((await atc.get(historyPath).expect(200)).body).toEqual(secondCorrection);
  });

  it("lists current Movement details so Airport users can find a history", async () => {
    const { body: arrival } = await requestLanding().expect(201);
    now = new Date("2030-01-07T02:01:00.000Z");
    await atc.post(`${airportPath()}/movements/${arrival.id}/corrections`).set("Origin", ORIGIN)
      .send({ field: "passengers", newValue: 58, reason: "Verified count" }).expect(200);

    const { body: movements } = await admin.get(`${airportPath()}/movements`).expect(200);
    expect(movements).toEqual([{
      movementId: arrival.id, direction: "arrival", flightNumber: "TST101", passengers: 58, cargoKg: null,
      latestState: "landing_requested", latestStateAt: "2030-01-07T02:00:00.000Z",
    }]);
  });

  it("rejects no-op, invalid, unrelated, and unexplained corrections", async () => {
    const { body: arrival } = await requestLanding().expect(201);
    const correct = (input: object) => atc.post(`${airportPath()}/movements/${arrival.id}/corrections`)
      .set("Origin", ORIGIN).send(input).expect(400);

    await correct({ field: "passengers", newValue: 52, reason: "No change" });
    await correct({ field: "passengers", newValue: 52.5, reason: "Fractional passengers" });
    await correct({ field: "passengers", newValue: 53, reason: "   " });
    await correct({ field: "cargoKg", newValue: 53, reason: "This is a passenger Movement" });
    const history = await atc.get(`${airportPath()}/movements/${arrival.id}/history`).expect(200);
    expect(history.body).toMatchObject({ passengers: 52, events: [{ type: "state", sequence: 1 }] });
  });

  it("shows the complete state history with its runway, stand, delay reason, actor, and time", async () => {
    const { body: runway } = await configure("runways", { designator: "09/27", status: "closed" }).expect(201);
    const { body: stand } = await configure("stands", { designator: "A01" }).expect(201);
    await admin.put(`${airportPath()}/operating-hours`).set("Origin", ORIGIN)
      .send({ windows: [{ weekday: 1, opensAt: "08:00", closesAt: "09:00" }] }).expect(200);
    const { body: arrival } = await requestLanding().expect(201);
    const historyPath = `${airportPath()}/movements/${arrival.id}/history`;

    now = new Date("2030-01-07T02:01:00.000Z");
    await atc.post(`${path()}/${arrival.id}/hold`).set("Origin", ORIGIN).send({ delayReason: "runway_closed" }).expect(200);
    await admin.patch(`${airportPath()}/runways/${runway.id}/status`).set("Origin", ORIGIN).send({ status: "open" }).expect(200);
    now = new Date("2030-01-07T02:02:00.000Z");
    await atc.post(`${path()}/${arrival.id}/clear-to-land`).set("Origin", ORIGIN).send({ runwayId: runway.id }).expect(200);
    now = new Date("2030-01-07T02:03:00.000Z");
    await atc.post(`${path()}/${arrival.id}/record-landing`).set("Origin", ORIGIN).expect(200);
    now = new Date("2030-01-07T02:04:00.000Z");
    await atc.post(`${path()}/${arrival.id}/assign-stand`).set("Origin", ORIGIN).send({ standId: stand.id }).expect(200);

    const { body: history } = await admin.get(historyPath).expect(200);
    expect(history.events).toEqual([
      {
        type: "state", state: "landing_requested", sequence: 1, actorId: atcMember.userId,
        occurredAt: "2030-01-07T02:00:00.000Z", runway: null, stand: null, delayReason: null,
      },
      {
        type: "state", state: "holding", sequence: 2, actorId: atcMember.userId,
        occurredAt: "2030-01-07T02:01:00.000Z", runway: null, stand: null, delayReason: "runway_closed",
      },
      {
        type: "state", state: "cleared_to_land", sequence: 3, actorId: atcMember.userId,
        occurredAt: "2030-01-07T02:02:00.000Z", runway: { id: runway.id, designator: "09/27" }, stand: null, delayReason: null,
      },
      {
        type: "state", state: "landed", sequence: 4, actorId: atcMember.userId,
        occurredAt: "2030-01-07T02:03:00.000Z", runway: { id: runway.id, designator: "09/27" }, stand: null, delayReason: null,
      },
      {
        type: "state", state: "on_stand", sequence: 5, actorId: atcMember.userId,
        occurredAt: "2030-01-07T02:04:00.000Z", runway: { id: runway.id, designator: "09/27" },
        stand: { id: stand.id, designator: "A01" }, delayReason: null,
      },
    ]);
  });

  it("shows corrected cargo values for departures and their history", async () => {
    const { body: stand } = await configure("stands", { designator: "A02" }).expect(201);
    const { body: departure } = await atc.post(`${airportPath()}/departures/request-takeoff`).set("Origin", ORIGIN).send({
      details: {
        flightNumber: "TST201", aircraftId: aircraft.id, operatorId: operator.id,
        route: "domestic", traffic: "cargo", cargoKg: 800,
      },
      parking: { standId: stand.id },
    }).expect(201);
    const historyPath = `${airportPath()}/movements/${departure.id}/history`;

    now = new Date("2030-01-07T02:01:00.000Z");
    const { body: history } = await atc.post(`${airportPath()}/movements/${departure.id}/corrections`).set("Origin", ORIGIN)
      .send({ field: "cargoKg", newValue: 850.5, reason: "Verified cargo manifest" }).expect(200);

    expect(history).toMatchObject({
      movementId: departure.id, direction: "departure", flightNumber: "TST201", passengers: null, cargoKg: 850.5,
      events: [
        { type: "state", state: "takeoff_requested", sequence: 1, actorId: atcMember.userId },
        {
          type: "correction", field: "cargoKg", oldValue: 800, newValue: 850.5,
          reason: "Verified cargo manifest", sequence: 2, actorId: atcMember.userId,
          occurredAt: "2030-01-07T02:01:00.000Z",
        },
      ],
    });
    expect((await atc.get(`${airportPath()}/departures`).expect(200)).body.movements[0]).toMatchObject({ cargoKg: 850.5 });
    expect((await admin.get(historyPath).expect(200)).body).toEqual(history);
  });

  it("keeps Parking time anchored to the on-stand event after a correction", async () => {
    const { body: runway } = await configure("runways", { designator: "09/27", status: "open" }).expect(201);
    const { body: stand } = await configure("stands", { designator: "A03" }).expect(201);
    await admin.put(`${airportPath()}/operating-hours`).set("Origin", ORIGIN)
      .send({ windows: [{ weekday: 1, opensAt: "08:00", closesAt: "10:00" }] }).expect(200);
    const { body: arrival } = await requestLanding().expect(201);
    now = new Date("2030-01-07T02:01:00.000Z");
    await atc.post(`${path()}/${arrival.id}/clear-to-land`).set("Origin", ORIGIN).send({ runwayId: runway.id }).expect(200);
    now = new Date("2030-01-07T02:02:00.000Z");
    await atc.post(`${path()}/${arrival.id}/record-landing`).set("Origin", ORIGIN).expect(200);
    now = new Date("2030-01-07T02:05:00.000Z");
    await atc.post(`${path()}/${arrival.id}/assign-stand`).set("Origin", ORIGIN).send({ standId: stand.id }).expect(200);
    now = new Date("2030-01-07T02:10:00.000Z");
    await atc.post(`${airportPath()}/movements/${arrival.id}/corrections`).set("Origin", ORIGIN)
      .send({ field: "passengers", newValue: 53, reason: "Verified count" }).expect(200);

    now = new Date("2030-01-07T03:05:00.000Z");
    const { body: departure } = await atc.post(`${airportPath()}/departures/request-takeoff`).set("Origin", ORIGIN).send({
      details: {
        flightNumber: "TST102", aircraftId: aircraft.id, operatorId: operator.id,
        route: "domestic", traffic: "passenger", passengers: 24,
      },
      parking: { arrivalId: arrival.id },
    }).expect(201);

    expect(departure.timeOnStandMinutes).toBe(60);
  });

  it("lets all Airport roles read history, limits correction to ATC, and hides another Airport", async () => {
    const { body: arrival } = await requestLanding().expect(201);
    const historyPath = `${airportPath()}/movements/${arrival.id}/history`;
    const correctionPath = `${airportPath()}/movements/${arrival.id}/corrections`;
    const financeEmail = testEmail("movement-history-finance");
    const managementEmail = testEmail("movement-history-management");
    await configure("members", { name: "History Finance", email: financeEmail, password: PASSWORD, role: "finance" }).expect(201);
    await configure("members", { name: "History Management", email: managementEmail, password: PASSWORD, role: "management" }).expect(201);
    const finance = await signIn(app, financeEmail);
    const management = await signIn(app, managementEmail);
    const input = { field: "passengers", newValue: 54, reason: "Verified count" };

    for (const viewer of [admin, atc, finance, management]) await viewer.get(historyPath).expect(200);
    for (const viewer of [admin, finance, management]) {
      await viewer.post(correctionPath).set("Origin", ORIGIN).send(input).expect(403);
    }

    const other = await createAirport(superAdmin);
    await atc.get(`/airports/${other.id}/movements/${arrival.id}/history`).expect(404);
    await atc.post(`/airports/${other.id}/movements/${arrival.id}/corrections`).set("Origin", ORIGIN).send(input).expect(404);
  });

  it("records a coded holding reason when no runway is free", async () => {
    await configure("runways", { designator: "09/27", status: "closed" }).expect(201);
    const { body: arrival } = await requestLanding().expect(201);
    const hold = (delayReason: string) => atc.post(`${path()}/${arrival.id}/hold`).set("Origin", ORIGIN)
      .send({ delayReason });
    await hold("free text").expect(400);
    const { body: held } = await hold("runway_closed").expect(200);
    expect(held.latestEntry).toMatchObject({
      state: "holding", delayReason: "runway_closed", sequence: 2, actorId: atcMember.userId,
    });
    expect((await atc.get(path()).expect(200)).body).toEqual([held]);
  });

  it("counts holding from the first reason until clearance, including repeated entries", async () => {
    const { body: runway } = await configure("runways", { designator: "09/27", status: "closed" }).expect(201);
    await admin.put(`${airportPath()}/operating-hours`).set("Origin", ORIGIN)
      .send({ windows: [{ weekday: 1, opensAt: "08:00", closesAt: "09:00" }] }).expect(200);
    const { body: arrival } = await requestLanding().expect(201);
    const command = (action: string) => atc.post(`${path()}/${arrival.id}/${action}`).set("Origin", ORIGIN);
    now = new Date("2030-01-07T02:01:00Z");
    await command("hold").send({ delayReason: "runway_closed" }).expect(200);
    await admin.patch(`${airportPath()}/runways/${runway.id}/status`).set("Origin", ORIGIN)
      .send({ status: "maintenance" }).expect(200);
    now = new Date("2030-01-07T02:03:00Z");
    const { body: updated } = await command("hold").send({ delayReason: "runway_maintenance" }).expect(200);
    expect(updated).toMatchObject({
      holdingMinutes: 2,
      latestEntry: { state: "holding", delayReason: "runway_maintenance", sequence: 3 },
    });
    now = new Date("2030-01-07T02:04:00Z");
    expect((await atc.get(path()).expect(200)).body[0].holdingMinutes).toBe(3);

    await admin.patch(`${airportPath()}/runways/${runway.id}/status`).set("Origin", ORIGIN)
      .send({ status: "open" }).expect(200);
    now = new Date("2030-01-07T02:05:30Z");
    const { body: cleared } = await command("clear-to-land").send({ runwayId: runway.id }).expect(200);
    expect(cleared).toMatchObject({ holdingMinutes: 4.5, latestEntry: { state: "cleared_to_land", sequence: 4 } });
    await command("hold").send({ delayReason: "runway_occupied" }).expect(409);

    now = new Date("2030-01-07T02:08:00Z");
    const { body: landed } = await command("record-landing").expect(200);
    expect(landed.holdingMinutes).toBe(4.5);
  });

  it("orders the live landing queue by emergency, priority, and original request time", async () => {
    const { body: runway } = await configure("runways", { designator: "09/27", status: "open" }).expect(201);
    await admin.put(`${airportPath()}/operating-hours`).set("Origin", ORIGIN)
      .send({ windows: [{ weekday: 1, opensAt: "08:00", closesAt: "09:00" }] }).expect(200);
    const cases = [
      { flightNumber: "TST101" },
      { flightNumber: "TST102", priority: true },
      { flightNumber: "TST103", emergency: true },
      { flightNumber: "TST104", priority: true },
      { flightNumber: "TST105", priority: true, emergency: true },
      { flightNumber: "TST106" },
    ];
    let clearedId = "";
    let holdingId = "";
    for (const fields of cases) {
      now = new Date(now.getTime() + 60_000);
      const { body } = await requestLanding(fields).expect(201);
      if (fields.flightNumber === "TST106") clearedId = body.id;
      if (fields.flightNumber === "TST102") holdingId = body.id;
    }
    const hold = () => atc.post(`${path()}/${holdingId}/hold`).set("Origin", ORIGIN)
      .send({ delayReason: "runway_occupied" });
    expect((await hold().expect(409)).body.message).toContain("unavailable");
    await atc.post(`${path()}/${clearedId}/clear-to-land`).set("Origin", ORIGIN)
      .send({ runwayId: runway.id }).expect(200);
    await hold().expect(200);
    const board = `${airportPath()}/live-board`;
    const { body } = await atc.get(board).expect(200);
    expect(body.landing.map(({ flightNumber }: { flightNumber: string }) => flightNumber))
      .toEqual(["TST103", "TST105", "TST102", "TST104", "TST101"]);
    expect(body.takeoff).toEqual([]);
  });

  it("requires an active stand and marks an unpaired take-off request", async () => {
    const { body: stand } = await configure("stands", { designator: "A12" }).expect(201);
    const fields = {
      flightNumber: "TST201", aircraftId: aircraft.id, operatorId: operator.id, route: "domestic",
      traffic: "passenger", passengers: 18,
    };
    const requestTakeoff = (parking: object) =>
      atc.post(`${airportPath()}/departures/request-takeoff`).set("Origin", ORIGIN).send({ details: fields, parking });
    await requestTakeoff({}).expect(400);
    await requestTakeoff({ standId: "11111111-1111-4111-8111-111111111111" }).expect(404);
    const { body } = await requestTakeoff({ standId: stand.id }).expect(201);
    expect(body).toMatchObject({
      flightNumber: "TST201", arrivalId: null, timeOnStandMinutes: null,
      latestEntry: {
        state: "takeoff_requested", sequence: 1, occurredAt: now.toISOString(), actorId: atcMember.userId,
        stand: { id: stand.id, designator: "A12" },
      },
    });
  });

  it("pairs a take-off request with its parked Arrival and derives time on stand", async () => {
    const { body: stand } = await configure("stands", { designator: "A12" }).expect(201);
    const { body: runway } = await configure("runways", { designator: "09/27", status: "open" }).expect(201);
    await admin.put(`${airportPath()}/operating-hours`).set("Origin", ORIGIN)
      .send({ windows: [{ weekday: 1, opensAt: "08:00", closesAt: "18:00" }] }).expect(200);
    const { body: arrival } = await requestLanding().expect(201);
    const arrivalCommand = (action: string) => atc.post(`${path()}/${arrival.id}/${action}`).set("Origin", ORIGIN);
    const details = {
      flightNumber: "TST201", aircraftId: aircraft.id, operatorId: operator.id, route: "international",
      traffic: "passenger", passengers: 18,
    };
    const takeoff = (parking: object, fields = details) => atc.post(`${airportPath()}/departures/request-takeoff`)
      .set("Origin", ORIGIN).send({ details: fields, parking });
    await takeoff({ arrivalId: arrival.id }).expect(409);
    await arrivalCommand("clear-to-land").send({ runwayId: runway.id }).expect(200);
    await arrivalCommand("record-landing").expect(200);
    now = new Date("2030-01-07T02:15:00Z");
    await arrivalCommand("assign-stand").send({ standId: stand.id }).expect(200);
    now = new Date("2030-01-07T03:00:00Z");

    const { body: otherAircraft } = await configure("aircraft", {
      registration: "TST-OTHER", aircraftTypeId, operatorId: operator.id,
    }).expect(201);
    await takeoff({ arrivalId: arrival.id }, { ...details, aircraftId: otherAircraft.id }).expect(409);
    await takeoff({ standId: stand.id }).expect(409);
    const { body: departure } = await takeoff({ arrivalId: arrival.id }).expect(201);
    expect(departure).toMatchObject({ arrivalId: arrival.id, timeOnStandMinutes: 45, latestEntry: { stand: { id: stand.id, designator: "A12" } } });
    await takeoff({ arrivalId: arrival.id }).expect(409);
    const departureCommand = (action: string) => atc.post(`${airportPath()}/departures/${departure.id}/${action}`)
      .set("Origin", ORIGIN);
    await departureCommand("clear-for-takeoff").send({ runwayId: runway.id }).expect(200);
    now = new Date("2030-01-07T03:10:00Z");
    const { body: departed } = await departureCommand("record-departure").expect(200);
    expect(departed).toMatchObject({ arrivalId: arrival.id, timeOnStandMinutes: 55, latestEntry: { state: "departed" } });
    expect((await atc.get(`${path()}/options`).expect(200)).body.stands).toEqual([{ id: stand.id, designator: "A12" }]);
    await takeoff({ arrivalId: arrival.id }).expect(409);
  });

  it("counts waiting from its first coded entry until take-off clearance", async () => {
    const { body: stand } = await configure("stands", { designator: "A12" }).expect(201);
    const { body: runway } = await configure("runways", { designator: "09/27", status: "closed" }).expect(201);
    await admin.put(`${airportPath()}/operating-hours`).set("Origin", ORIGIN)
      .send({ windows: [{ weekday: 1, opensAt: "08:00", closesAt: "09:00" }] }).expect(200);
    const departures = `${airportPath()}/departures`;
    const { body } = await atc.post(`${departures}/request-takeoff`).set("Origin", ORIGIN).send({
      details: { flightNumber: "TST201", aircraftId: aircraft.id, operatorId: operator.id,
        route: "domestic", traffic: "passenger", passengers: 18 },
      parking: { standId: stand.id },
    }).expect(201);
    const command = (action: string) => atc.post(`${departures}/${body.id}/${action}`).set("Origin", ORIGIN);
    const status = (status: string) => admin.patch(`${airportPath()}/runways/${runway.id}/status`)
      .set("Origin", ORIGIN).send({ status }).expect(200);
    await command("wait-at-stand").send({ delayReason: "free text" }).expect(400);
    now = new Date("2030-01-07T02:05:00Z");
    await command("wait-at-stand").send({ delayReason: "runway_closed" }).expect(200);
    await status("maintenance");
    now = new Date("2030-01-07T02:08:00Z");
    const { body: waiting } = await command("wait-at-stand").send({ delayReason: "runway_maintenance" }).expect(200);
    expect(waiting).toMatchObject({ waitingMinutes: 3, latestEntry: {
      state: "waiting_at_stand", delayReason: "runway_maintenance", sequence: 3, stand: { id: stand.id },
    }});
    await status("open");
    now = new Date("2030-01-07T02:10:30Z");
    const { body: cleared } = await command("clear-for-takeoff").send({ runwayId: runway.id }).expect(200);
    expect(cleared).toMatchObject({ waitingMinutes: 5.5, latestEntry: { state: "cleared_for_takeoff", runway: { id: runway.id } } });
    await command("wait-at-stand").send({ delayReason: "runway_occupied" }).expect(409);
  });

  it("shares runway reservations and frees the runway and stand when departure is recorded", async () => {
    const { body: stand } = await configure("stands", { designator: "A12" }).expect(201);
    const { body: runway } = await configure("runways", { designator: "09/27", status: "open" }).expect(201);
    const departures = `${airportPath()}/departures`;
    const takeoff = () => atc.post(`${departures}/request-takeoff`).set("Origin", ORIGIN).send({
      details: { flightNumber: "TST201", aircraftId: aircraft.id, operatorId: operator.id,
        route: "domestic", traffic: "passenger", passengers: 18 },
      parking: { standId: stand.id },
    });
    const { body: departure } = await takeoff().expect(201);
    const cmd = (action: string) => atc.post(`${departures}/${departure.id}/${action}`).set("Origin", ORIGIN);
    await cmd("record-departure").expect(409);
    expect((await cmd("clear-for-takeoff").send({ runwayId: runway.id }).expect(409)).body.message)
      .toContain("operating hours");
    await admin.put(`${airportPath()}/operating-hours`).set("Origin", ORIGIN)
      .send({ windows: [{ weekday: 1, opensAt: "08:00", closesAt: "09:00" }] }).expect(200);

    const { body: incoming } = await configure("aircraft", {
      registration: "TST-INCOMING", aircraftTypeId, operatorId: operator.id,
    }).expect(201);
    const { body: first } = await requestLanding({ aircraftId: incoming.id }).expect(201);
    const arrivalCommand = (id: string, action: string) => atc.post(`${path()}/${id}/${action}`).set("Origin", ORIGIN);
    const clearArrival = (id: string) => arrivalCommand(id, "clear-to-land").send({ runwayId: runway.id });
    await clearArrival(first.id).expect(200);
    expect((await cmd("clear-for-takeoff").send({ runwayId: runway.id }).expect(409)).body.message).toContain("occupied");
    await arrivalCommand(first.id, "record-landing").expect(200);
    await cmd("clear-for-takeoff").send({ runwayId: runway.id }).expect(200);
    const { body: next } = await requestLanding({ aircraftId: incoming.id }).expect(201);
    expect((await clearArrival(next.id).expect(409)).body.message).toContain("occupied");
    await arrivalCommand(first.id, "assign-stand").send({ standId: stand.id }).expect(409);
    const { body: departed } = await cmd("record-departure").expect(200);
    expect(departed).toMatchObject({ timeOnStandMinutes: null, latestEntry: {
      state: "departed", runway: { id: runway.id }, stand: { id: stand.id },
    } });
    await cmd("record-departure").expect(409);
    await clearArrival(next.id).expect(200);
    await arrivalCommand(first.id, "assign-stand").send({ standId: stand.id }).expect(200);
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
        runway: { id: runway.id, designator: "09/27" }, stand: null, delayReason: null,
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
      runway: { id: runway.id, designator: "09/27" }, stand: null, delayReason: null,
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
      runway: { id: runway.id, designator: "09/27" }, stand: { id: stand.id, designator: "A01" }, delayReason: null,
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

  it("rejects database UPDATE and DELETE on Movement history and preserves correction entries", async () => {
    const { body: arrival } = await requestLanding().expect(201);
    const { body: corrected } = await atc.post(`${airportPath()}/movements/${arrival.id}/corrections`).set("Origin", ORIGIN)
      .send({ field: "passengers", newValue: 53, reason: "Verified count" }).expect(200);
    const prisma = app.get(PrismaService);
    await expect(prisma.$executeRaw`
      UPDATE movement_entries SET occurred_at = '2030-01-07T00:00:00' WHERE airport_id = ${airport.id} AND movement_id = ${arrival.id}
    `).rejects.toThrow(/Movement history is append-only/);
    await expect(prisma.$executeRaw`
      DELETE FROM movement_entries WHERE airport_id = ${airport.id} AND movement_id = ${arrival.id}
    `).rejects.toThrow(/Movement history is append-only/);
    const correctionSequence = corrected.events.at(-1).sequence;
    await expect(prisma.$executeRaw`
      UPDATE movement_entries SET correction_new_value = '54'::jsonb
      WHERE airport_id = ${airport.id} AND movement_id = ${arrival.id} AND sequence = ${correctionSequence}
    `).rejects.toThrow(/Movement history is append-only/);
    await expect(prisma.$executeRaw`
      DELETE FROM movement_entries WHERE airport_id = ${airport.id} AND movement_id = ${arrival.id} AND sequence = ${correctionSequence}
    `).rejects.toThrow(/Movement history is append-only/);
    expect((await atc.get(path()).expect(200)).body[0]).toMatchObject({ passengers: 53, latestEntry: arrival.latestEntry });
    expect((await admin.get(`${airportPath()}/movements/${arrival.id}/history`).expect(200)).body).toEqual(corrected);
  });

  it("allows only ATC to record steps within the active Airport", async () => {
    const { body: arrival } = await requestLanding().expect(201);
    const financeEmail = testEmail("arrival-finance");
    await configure("members", { name: "Test Finance", email: financeEmail, password: PASSWORD, role: "finance" }).expect(201);
    const finance = await signIn(app, financeEmail);
    for (const agent of [admin, finance]) {
      await agent.get(`${airportPath()}/live-board`).expect(403);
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

  describe("live board connections", () => {
    let url: string;
    const clients: Socket[] = [];

    beforeAll(async () => {
      await app.listen(0, "127.0.0.1");
      url = await app.getUrl();
    });

    afterEach(() => {
      for (const client of clients.splice(0)) client.disconnect();
    });

    async function sessionCookie(email: string) {
      const response = await request(app.getHttpServer()).post("/api/auth/sign-in/email").set("Origin", ORIGIN)
        .send({ email, password: PASSWORD }).expect(200);
      const cookies = response.get("Set-Cookie");
      if (!cookies?.length) throw new Error("Sign-in did not return a session cookie");
      return cookies.map((cookie) => cookie.split(";")[0]).join("; ");
    }

    function client(cookie?: string, origin = ORIGIN, airportId?: string) {
      const socket = io(url, {
        autoConnect: false,
        reconnection: false,
        timeout: 2000,
        transports: ["websocket"],
        extraHeaders: cookie ? { Cookie: cookie, Origin: origin } : { Origin: origin },
        auth: { airportId },
      });
      clients.push(socket);
      return socket;
    }

    function connect(socket: Socket) {
      return new Promise<void>((resolve, reject) => {
        socket.once("connect", resolve);
        socket.once("connect_error", reject);
        socket.connect();
      });
    }

    it("pushes committed Movement changes only to the active Airport room", async () => {
      const other = await createAirport(superAdmin);
      const otherAdminEmail = testEmail("other-board-admin");
      const observerEmail = testEmail("other-board-management");
      await addAirportAdmin(superAdmin, other.id, otherAdminEmail);
      const otherAdmin = await signIn(app, otherAdminEmail);
      await otherAdmin.post(`/airports/${other.id}/members`).set("Origin", ORIGIN)
        .send({ name: "Test Management", email: observerEmail, password: PASSWORD, role: "management" })
        .expect(201);
      const observer = await signIn(app, observerEmail);
      await observer.get(`/airports/${other.id}/live-board`).expect(200);
      await observer.get(`${airportPath()}/live-board`).expect(404);

      // Clients cannot override their Airport by supplying another ID in the handshake.
      const same = client(await sessionCookie(atcEmail), ORIGIN, other.id);
      const foreign = client(await sessionCookie(observerEmail), ORIGIN, airport.id);
      const foreignEvents: string[] = [];
      foreign.on("movements:changed", () => foreignEvents.push("movements:changed"));
      await Promise.all([connect(same), connect(foreign)]);
      const received = new Promise<void>((resolve) => same.once("movements:changed", resolve));

      const { body: arrival } = await requestLanding().expect(201);
      expect(await Promise.race([received.then(() => "received"), delay(1500, "timeout")])).toBe("received");
      const { body } = await atc.get(`${airportPath()}/live-board`).expect(200);
      expect(body.landing.map(({ id }: { id: string }) => id)).toEqual([arrival.id]);
      await delay(150);
      expect(foreignEvents).toEqual([]);
    });

    it("disconnects a signed-out subscriber before delivering further changes", async () => {
      const cookie = await sessionCookie(atcEmail);
      const socket = client(cookie);
      await connect(socket);
      const events: string[] = [];
      socket.on("movements:changed", () => events.push("movement"));
      const disconnected = new Promise<string>((resolve) => socket.once("disconnect", resolve));
      await request(app.getHttpServer()).post("/api/auth/sign-out").set({ Origin: ORIGIN, Cookie: cookie }).expect(200);
      await requestLanding().expect(201);
      expect(await Promise.race([disconnected, delay(1500, "timeout")])).toBe("io server disconnect");
      expect(events).toEqual([]);
    });

    it("streams take-off requests and clearance changes to the live board", async () => {
      const { body: stand } = await configure("stands", { designator: "A12" }).expect(201);
      const { body: runway } = await configure("runways", { designator: "09/27", status: "open" }).expect(201);
      await admin.put(`${airportPath()}/operating-hours`).set("Origin", ORIGIN)
        .send({ windows: [{ weekday: 1, opensAt: "08:00", closesAt: "09:00" }] }).expect(200);
      const board = `${airportPath()}/live-board`;
      const departures = `${airportPath()}/departures`;
      const socket = client(await sessionCookie(atcEmail));
      await connect(socket);
      const changed = () => {
        const received = new Promise<string>((resolve) => socket.once("movements:changed", () => resolve("received")));
        return Promise.race([received, delay(2500, "timeout")]);
      };
      const requested = changed();
      const { body: departure } = await atc.post(`${departures}/request-takeoff`).set("Origin", ORIGIN).send({
        details: { flightNumber: "TST201", aircraftId: aircraft.id, operatorId: operator.id,
          route: "domestic", traffic: "passenger", passengers: 18, priority: true },
        parking: { standId: stand.id },
      }).expect(201);
      expect((await atc.get(board).expect(200)).body.takeoff).toEqual([departure]);
      expect(await requested).toBe("received");

      const cleared = changed();
      await atc.post(`${departures}/${departure.id}/clear-for-takeoff`).set("Origin", ORIGIN)
        .send({ runwayId: runway.id }).expect(200);
      expect(await cleared).toBe("received");
      expect((await atc.get(board).expect(200)).body.takeoff).toEqual([]);
      expect((await atc.get(departures).expect(200)).body.movements[0].latestEntry.state).toBe("cleared_for_takeoff");
      await admin.get(departures).expect(403);
      const other = await createAirport(superAdmin);
      await atc.get(`/airports/${other.id}/departures`).expect(404);
    });

    it("authenticates the live board handshake with the existing session and trusted origin", async () => {
      await expect(connect(client())).rejects.toThrow("Sign in to view the live board");
      const cookie = await sessionCookie(atcEmail);
      await expect(connect(client(cookie, "https://untrusted.example.test"))).rejects.toThrow();
      await expect(connect(client(cookie))).resolves.toBeUndefined();
    });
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
