import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import {
  creditNoteSchema, operationsReportKind, revenueReportKind, type AirportReport, type DraftInvoice,
} from "@runwayledger/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ConfigurationClock } from "../runway-configuration/configuration-clock";
import { TenantDatabase } from "../tenancy";
import {
  addAirportAdmin, type Agent, bootApp, createAirport, ORIGIN, PASSWORD, signIn, signInAsNewSuperAdmin, testEmail,
} from "../test/http";
import { readWorkbook } from "../test/workbook";

const operatorName = "= Sample Operator";
const reason = "Reviewed \"Gate 2\" – নথি ✈";
const pdfReason = "Reviewed \"Gate 2\" & stand A01";
const now = new Date("2030-01-07T02:00:00.000Z");

function pdfText(bytes: Buffer): string {
  return [...bytes.toString("latin1").matchAll(/<([0-9a-f]+)>/gi)]
    .map(([, text]) => Buffer.from(text!, "hex").toString("latin1")).join("");
}

describe.skipIf(!process.env.DATABASE_URL)("Text handling through the Airport API", () => {
  let app: INestApplication;
  let admin: Agent;
  let atc: Agent;
  let finance: Agent;
  let airportId: string;
  let airportPath: string;
  let operatorId: string;
  let aircraftTypeId: string;
  let aircraftId: string;
  let runwayId: string;

  beforeAll(async () => {
    app = await bootApp([], (builder) => builder.overrideProvider(ConfigurationClock).useValue({ now: () => now }));
    const superAdmin = await signInAsNewSuperAdmin(app);
    const airport = await createAirport(superAdmin);
    airportId = airport.id;
    airportPath = `/airports/${airport.id}`;
    const email = testEmail("text-admin");
    await addAirportAdmin(superAdmin, airport.id, email);
    admin = await signIn(app, email);

    async function addUser(role: "atc" | "finance") {
      const email = testEmail(`text-${role}`);
      const { body } = await admin.post(`${airportPath}/members`).set("Origin", ORIGIN)
        .send({ role, email, name: role, password: PASSWORD }).expect(201);
      return { session: await signIn(app, email), userId: body.userId as string };
    }

    const atcUser = await addUser("atc");
    atc = atcUser.session;
    finance = (await addUser("finance")).session;
    const { body: aircraftType } = await superAdmin.post("/aircraft-types").set("Origin", ORIGIN)
      .send({ icaoCode: "QUTX", category: "Test aircraft", mtowKg: 20000, seats: 25 }).expect(201);
    aircraftTypeId = aircraftType.id;

    const { body: operator } = await admin.post(`${airportPath}/operators`).set("Origin", ORIGIN)
      .send({ name: operatorName, icaoCode: "QTX", type: "domestic", billingContact: "billing@example.test" }).expect(201);
    expect(operator.name).toBe(operatorName);
    operatorId = operator.id;
    const { body: aircraft } = await admin.post(`${airportPath}/aircraft`).set("Origin", ORIGIN)
      .send({ registration: "TEST-TEXT", aircraftTypeId, operatorId }).expect(201);
    aircraftId = aircraft.id;
    const { body: runway } = await admin.post(`${airportPath}/runways`).set("Origin", ORIGIN)
      .send({ designator: "09/27", status: "open" }).expect(201);
    runwayId = runway.id;
    await admin.put(`${airportPath}/operating-hours`).set("Origin", ORIGIN)
      .send({ windows: [{ weekday: 1, opensAt: "00:00", closesAt: "24:00" }] }).expect(200);
    await admin.post(`${airportPath}/tariff-versions`).set("Origin", ORIGIN)
      .send({
        effectiveFrom: "2030-01-01", approvedById: atcUser.userId,
        rules: [{ chargeType: "Landing charge", basis: "flat", rateMinor: 10000 }],
      }).expect(201);
  }, 30000);
  afterAll(async () => { await app?.close(); });

  async function recordCounts() {
    return app.get(TenantDatabase).run(airportId, async (tx) => ({
      invoices: await tx.invoice.count({ where: { airportId } }),
      payments: await tx.payment.count({ where: { airportId } }),
      creditNotes: await tx.creditNote.count({ where: { airportId } }),
      movements: await tx.movement.count({ where: { airportId } }),
    }));
  }

  it("keeps leading symbols in Operator names and returns field-level 400s for invalid registry identifiers", async () => {
    for (const [resource, field, extra] of [
      ["stands", "designator", {}],
      ["aircraft", "registration", { aircraftTypeId, operatorId }],
    ] as const) {
      const response = await admin.post(`${airportPath}/${resource}`).set("Origin", ORIGIN)
        .send({ ...extra, [field]: "Gate <2>" }).expect(400);
      expect(response.body).toMatchObject({
        message: "Invalid request", issues: [{ path: field, message: expect.any(String) }],
      });
    }
    const response = await admin.get(`${airportPath}/operators`).expect(200);
    expect(response.body).toEqual([expect.objectContaining({ id: operatorId, name: operatorName })]);
  });

  it("round-trips billing and Movement text and prints it as literal PDF text", async () => {
    const before = await recordCounts();
    expect(before).toEqual({ invoices: 0, payments: 0, creditNotes: 0, movements: 0 });
    const { body: arrival } = await atc.post(`${airportPath}/arrivals/request-landing`).set("Origin", ORIGIN)
      .send({
        flightNumber: "TST810", aircraftId, operatorId, route: "domestic", traffic: "passenger", passengers: 14,
      }).expect(201);
    const arrivalPath = `${airportPath}/arrivals/${arrival.id}`;
    await atc.post(`${arrivalPath}/clear-to-land`).set("Origin", ORIGIN).send({ runwayId }).expect(200);
    await atc.post(`${arrivalPath}/record-landing`).set("Origin", ORIGIN).expect(200);
    const movementPath = `${airportPath}/movements/${arrival.id}`;
    await atc.post(`${movementPath}/corrections`).set("Origin", ORIGIN)
      .send({ field: "passengers", newValue: 15, reason }).expect(200);
    const history = await atc.get(`${movementPath}/history`).expect(200);
    expect(history.body.events).toContainEqual(expect.objectContaining({ type: "correction", reason }));

    const list = async (): Promise<DraftInvoice[]> => (await finance.get(`${airportPath}/invoices`).expect(200)).body;
    const find = async () => (await list()).find((row) => row.movementId === arrival.id);
    await expect.poll(find, { timeout: 15000 }).toMatchObject({ status: "draft", operatorName });
    const draft = (await find())!;
    const invoicePath = `${airportPath}/invoices/${draft.id}`;
    await finance.post(`${invoicePath}/manual-lines`).set("Origin", ORIGIN)
      .send({ description: "Gate <2> handling", reason, rateMinor: 300 }).expect(201);
    expect((await find())?.manualLines).toMatchObject([{ reason }]);
    await finance.post(`${invoicePath}/issue`).set("Origin", ORIGIN).expect(200);

    const payment = { amountMinor: 200, method: "O'Brien & Co.", reference: reason };
    const recorded = await finance.post(`${invoicePath}/payments`).set("Origin", ORIGIN)
      .send({ ...payment, idempotencyKey: randomUUID() }).expect(201);
    expect(recorded.body).toMatchObject(payment);
    const credits = `${invoicePath}/credit-notes`;
    const { body } = await finance.post(credits).set("Origin", ORIGIN)
      .send({ amountMinor: 100, mode: "amount", reason: pdfReason, idempotencyKey: randomUUID() }).expect(201);
    const credit = creditNoteSchema.parse(body);
    expect(credit.reason).toBe(pdfReason);
    expect(creditNoteSchema.array().parse((await finance.get(credits).expect(200)).body)).toEqual([credit]);

    const invoicePdf = await finance.get(`${invoicePath}/pdf`).expect(200).expect("Content-Type", /application\/pdf/);
    expect(pdfText(invoicePdf.body)).toContain(operatorName);
    expect(pdfText(invoicePdf.body)).toContain("Gate <2> handling");
    const creditPdf = await finance.get(`${credits}/${credit.id}/pdf`).expect(200).expect("Content-Type", /application\/pdf/);
    expect(pdfText(creditPdf.body)).toContain(pdfReason);

    const reportRoutes = [
      ...operationsReportKind.options.map((kind) => ({ session: admin, path: `reports/${kind}` })),
      ...revenueReportKind.options.map((kind) => ({ session: finance, path: `reports/revenue/${kind}` })),
    ];
    const reportsShowingOperator: string[] = [];
    for (const { session, path } of reportRoutes) {
      const url = `${airportPath}/${path}`;
      const [json, csv, excel] = await Promise.all([
        session.get(url).query({ operatorId }).expect(200),
        session.get(url).query({ operatorId, format: "csv" }).expect(200).expect("Content-Type", /text\/csv/),
        session.get(url).query({ operatorId, format: "xlsx" }).buffer(true).parse((response, done) => {
          const chunks: Buffer[] = [];
          response.on("data", (chunk: Buffer) => chunks.push(chunk));
          response.on("end", () => done(null, Buffer.concat(chunks)));
          response.on("error", done);
        }).expect(200).expect("Content-Type", /spreadsheetml/),
        session.get(url).query({ operatorId, format: "pdf" }).expect(200).expect("Content-Type", /application\/pdf/),
      ]);
      const workbook = readWorkbook(excel.body);
      expect(workbook.hasFormulas, path).toBe(false);
      const report: AirportReport = json.body;
      if (path === "reports/revenue/aircraft-billing") {
        const row = report.tables.flatMap((table) => table.rows).find((cells) => cells.includes(payment.method));
        expect(row).toEqual(expect.arrayContaining([payment.method, payment.reference]));
      }
      if (report.tables.some(({ rows }) => rows.some((row) => row.includes(operatorName)))) {
        reportsShowingOperator.push(path);
        expect(csv.text, path).toContain(`"'${operatorName}"`);
        expect(workbook.textCells, path).toContain(operatorName);
      }
    }
    expect(reportsShowingOperator).toEqual(expect.arrayContaining([
      "reports/movements", "reports/revenue/operator-revenue", "reports/revenue/aircraft-billing",
    ]));
    expect(await recordCounts()).toEqual({ invoices: 1, payments: 1, creditNotes: 1, movements: 1 });
  }, 45000);
});
