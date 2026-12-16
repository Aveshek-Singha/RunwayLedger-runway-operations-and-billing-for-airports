import type { INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { Airport, AirportReport, AirportRole } from "@runwayledger/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ConfigurationClock } from "../runway-configuration/configuration-clock";
import { TenantDatabase } from "../tenancy";
import { readWorkbook } from "../test/workbook";
import {
  addAirportAdmin, type Agent, bootApp, createAirport, ORIGIN, PASSWORD,
  signIn, signInAsNewSuperAdmin, testEmail,
} from "../test/http";

describe.skipIf(!process.env.DATABASE_URL)("Revenue reports", () => {
  let app: INestApplication;
  let airport: Airport;
  let admin: Agent;
  let finance: Agent;
  let superAdmin: Agent;
  let bdtOperatorId: string;
  let usdOperatorId: string;
  let runwayId: string;
  const path = () => `/airports/${airport.id}/reports/revenue`;

  async function member(role: AirportRole) {
    const email = testEmail(`revenue-${role}`);
    await admin.post(`/airports/${airport.id}/members`).set("Origin", ORIGIN)
      .send({ name: role, email, password: PASSWORD, role }).expect(201);
    return signIn(app, email);
  }

  beforeAll(async () => {
    const now = new Date("2030-01-07T19:00:00.000Z");
    app = await bootApp([], (builder) => builder.overrideProvider(ConfigurationClock).useValue({ now: () => now }));
    superAdmin = await signInAsNewSuperAdmin(app);
    airport = await createAirport(superAdmin);
    const email = testEmail("revenue-admin");
    const actor = await addAirportAdmin(superAdmin, airport.id, email);
    admin = await signIn(app, email);
    finance = await member("finance");
    const { body: aircraftType } = await superAdmin.post("/aircraft-types").set("Origin", ORIGIN)
      .send({ icaoCode: "QRVR", category: "Test aircraft", mtowKg: 20000, seats: 80 }).expect(201);
    const airportId = airport.id;
    const database: TenantDatabase = app.get(TenantDatabase);
    await database.run(airportId, async (tx) => {
      const runway = await tx.runway.create({ data: { airportId, designator: "09/27" } });
      const otherRunway = await tx.runway.create({ data: { airportId, designator: "10/28" } });
      runwayId = runway.id;
      const tariff = await tx.tariffVersion.create({
        data: { airportId, effectiveFrom: new Date("2030-01-01"), approvedById: actor.userId,
          approvedByName: "Test approver", rules: [{ chargeType: "Landing charge", basis: "flat", rateMinor: 10000 }] },
      });
      const bdt = await tx.operator.create({ data: {
        airportId, name: "Domestic Operator", icaoCode: "QBD", billingContact: "bdt@example.test",
        type: "domestic", billingCurrency: "BDT",
      } });
      bdtOperatorId = bdt.id;
      const usd = await tx.operator.create({ data: {
        airportId, name: "International Operator", icaoCode: "QUS", billingContact: "usd@example.test",
        type: "international", billingCurrency: "USD",
      } });
      usdOperatorId = usd.id;
      const happenedAt = new Date("2030-01-06T10:00:00.000Z");
      async function invoice(number: number, operator: typeof bdt, totalMinor: number, issue?: string, rate?: string) {
        const aircraft = await tx.aircraft.create({ data: {
          airportId, operatorId: operator.id, aircraftTypeId: aircraftType.id, registration: `TST-R${number}`,
        } });
        const movement = await tx.movement.create({ data: {
          airportId, aircraftId: aircraft.id, operatorId: operator.id, flightNumber: `QREV${number}`,
          direction: "arrival", route: operator.type, passengers: 10,
        } });
        await tx.movementEntry.create({ data: {
          airportId, movementId: movement.id, sequence: 1, state: "landed", occurredAt: happenedAt,
          actorId: actor.userId, runwayId: number === 3 ? otherRunway.id : runwayId,
        } });
        const currency = operator.billingCurrency;
        const tariffAmount = number === 1 ? totalMinor - 1000 : totalMinor;
        return tx.invoice.create({ data: {
          airportId, movementId: movement.id, happenedAt, currency, mtowKg: 20000, vatRateBasisPoints: 0,
          tariffVersionId: tariff.id, bdtPerUsd: rate,
          manualLines: number === 1 ? [{
            id: randomUUID(), description: "Extra handling", rateMinor: 1000, reason: "Test reason",
            actorId: actor.userId, recordedAt: happenedAt.toISOString(),
          }] : [],
          pricing: { currency, subtotalMinor: tariffAmount, vatMinor: 0, totalMinor: tariffAmount,
            lines: [{
              type: "Landing charge", basis: "flat", quantity: 1, rate: { minorUnitsBdt: 9000 },
              baseAmountMinor: 9000, amountMinor: tariffAmount,
            }] },
          ...(issue ? {
            invoiceNumber: number, issuedAt: new Date(issue), issuedById: actor.userId, issuedByName: "Test approver",
            exchangeRateEffectiveDate: rate ? new Date("2030-01-01") : null,
          } : {}),
        } });
      }
      const domestic = await invoice(1, bdt, 10000, "2030-01-07T08:00:00.000Z");
      const international = await invoice(2, usd, 101, "2030-01-07T17:00:00.000Z", "120.5");
      await invoice(3, usd, 200, "2030-01-07T18:30:00.000Z", "125");
      await invoice(4, bdt, 90000);
      await tx.creditNote.create({ data: {
        airportId, invoiceId: international.id, creditNoteNumber: 1, amountMinor: 21n, reason: "Test correction",
        issuedAt: now, issuedById: actor.userId,
      } });
      await tx.payment.create({ data: {
        airportId, invoiceId: domestic.id, amountMinor: 3500n, method: "cash", reference: "TEST-PMT-1",
        recordedAt: now, recordedById: actor.userId,
      } });
    });
  }, 30_000);

  afterAll(async () => { await app?.close(); });

  it("closes each Airport day using issued Invoices and Credit Notes at their stored rates", async () => {
    const today: AirportReport = (await finance.get(`${path()}/daily-revenue`).expect(200)).body;
    expect(today.airportDate).toBe("2030-01-08");
    expect(today.tables[0]?.rows).toEqual([["2030-01-08", 250, 25.31, 224.69]]);
    const previous: AirportReport = (await finance.get(`${path()}/daily-revenue?from=2030-01-07`).expect(200)).body;
    expect(previous.airportDate).toBe("2030-01-07");
    expect(previous.tables[0]?.rows).toEqual([["2030-01-07", 221.71, 0, 221.71]]);
  });

  it("totals an inclusive date range and applies Operator and runway filters to each document", async () => {
    const url = `${path()}/date-range-revenue?from=2030-01-07&to=2030-01-08`;
    const range: AirportReport = (await finance.get(url).expect(200)).body;
    expect(range.tables[0]?.rows).toEqual([[471.71, 25.31, 446.4]]);
    const byOperator: AirportReport = (await finance.get(`${url}&operatorId=${usdOperatorId}`).expect(200)).body;
    expect(byOperator.tables[0]?.rows).toEqual([[371.71, 25.31, 346.4]]);
    const byRunway: AirportReport = (await finance.get(`${url}&runwayId=${runwayId}`).expect(200)).body;
    expect(byRunway.tables[0]?.rows).toEqual([[221.71, 25.31, 196.4]]);
    await finance.get(`${path()}/date-range-revenue?from=2030-01-08&to=2030-01-07`).expect(400);
  });

  it("ranks Operators by net revenue and includes credit-only activity", async () => {
    const url = `${path()}/operator-revenue`;
    const all: AirportReport = (await finance.get(url).expect(200)).body;
    expect(all.tables[0]?.rows).toEqual([
      ["International Operator", 371.71, 25.31, 346.4],
      ["Domestic Operator", 100, 0, 100],
    ]);
    const credits: AirportReport = (await finance.get(
      `${url}?from=2030-01-08&to=2030-01-08&runwayId=${runwayId}`,
    ).expect(200)).body;
    expect(credits.tables[0]?.rows).toEqual([["International Operator", 0, 25.31, -25.31]]);
    const domestic: AirportReport = (await finance.get(`${url}?operatorId=${bdtOperatorId}`).expect(200)).body;
    expect(domestic.tables[0]?.rows).toEqual([["Domestic Operator", 100, 0, 100]]);
  });

  it("reconciles each Movement to its issued Invoice, charges, Credit Notes and payments", async () => {
    const report: AirportReport = (await finance.get(
      `${path()}/aircraft-billing?from=2030-01-08&to=2030-01-08`,
    ).expect(200)).body;
    expect(report.tables.find(({ title }) => title === "Movements")?.rows).toEqual([
      ["QREV1", "Arrival", "TST-R1", "Domestic Operator", "09/27", "2030-01-06 16:00:00", 1, 0],
      ["QREV2", "Arrival", "TST-R2", "International Operator", "09/27", "2030-01-06 16:00:00", 2, -25.31],
      ["QREV3", "Arrival", "TST-R3", "International Operator", "10/28", "2030-01-06 16:00:00", 3, 250],
    ]);
    expect(report.tables.find(({ title }) => title === "Issued Invoices")?.rows[0])
      .toEqual([1, "2030-01-07 14:00:00", "BDT", null, 100, 0, 100, 20000, "2030-01-01"]);
    expect(report.tables.find(({ title }) => title === "Charge lines")?.rows).toContainEqual(
      [1, "Extra handling", "Manual line", 1, "BDT 10", "BDT", 10, "Test reason"],
    );
    expect(report.tables.find(({ title }) => title === "Credit Notes")?.rows).toEqual([
      [2, 1, "2030-01-08 01:00:00", "USD", 0.21, 25.31, "Test correction", null],
    ]);
    expect(report.tables.find(({ title }) => title === "Payments")?.rows).toEqual([
      [1, "2030-01-08 01:00:00", "cash", "TEST-PMT-1", "BDT", 35],
    ]);
  });

  it("gives Finance and Management access to revenue reports and filter options at the active Airport", async () => {
    const management = await member("management");
    const atc = await member("atc");
    const anotherAirport = await createAirport(superAdmin, { baseCurrency: "USD" });
    for (const viewer of [finance, management]) {
      const { body } = await viewer.get(`${path()}/options`).expect(200);
      expect(body).toMatchObject({
        operators: [{ id: bdtOperatorId }, { id: usdOperatorId }],
        runways: [{ id: runwayId }, { designator: "10/28" }],
      });
      await viewer.get(`${path()}/daily-revenue`).expect(200).expect("Cache-Control", "private, no-store");
      await viewer.get(`/airports/${anotherAirport.id}/reports/revenue/daily-revenue`).expect(404);
    }
    await atc.get(`${path()}/options`).expect(403);
    await atc.get(`${path()}/daily-revenue`).expect(403);
    await atc.get(`${path()}/aircraft-billing?format=csv`).expect(403);
    await admin.get(`${path()}/daily-revenue`).expect(403);
    await finance.get(`/airports/${airport.id}/reports/movements`).expect(403);
  }, 20_000);

  it("exports the filtered data from all four reports as CSV, Excel and PDF", async () => {
    const cases = [
      ["daily-revenue", "224.69"],
      ["date-range-revenue", "224.69"],
      ["operator-revenue", "International Operator"],
      ["aircraft-billing", "TEST-PMT-1"],
    ] as const;
    const period = { from: "2030-01-08", to: "2030-01-08" };
    for (const [kind, sample] of cases) {
      const url = `${path()}/${kind}`;
      const filters = kind === "daily-revenue" ? { from: period.from } : period;
      const csv = await finance.get(url).query({ ...filters, format: "csv" })
        .expect(200).expect("Content-Type", /text\/csv/)
        .expect("Content-Disposition", `attachment; filename="${kind}.csv"`);
      expect(csv.text).toContain(sample);
      if (kind === "daily-revenue") expect(csv.text).toContain('"2030-01-08",250,25.31,224.69');
      expect(csv.text).not.toContain("QREV4");
      for (const [format, media, signature] of [
        ["xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "504b0304"],
        ["pdf", "application/pdf", "255044462d"],
      ] as const) {
        const file = await finance.get(url).query({ ...filters, format }).buffer(true)
          .parse((response, callback) => {
            const chunks: Buffer[] = [];
            response.on("data", (chunk: Buffer) => chunks.push(chunk));
            response.on("end", () => callback(null, Buffer.concat(chunks)));
          }).expect(200).expect("Content-Type", media)
          .expect("Content-Disposition", `attachment; filename="${kind}.${format}"`);
        expect((file.body as Buffer).toString("hex").startsWith(signature)).toBe(true);
        if (kind !== "daily-revenue") continue;
        if (format === "xlsx") {
          const workbook = readWorkbook(file.body);
          expect(workbook.textCells).toContain(period.from);
          expect(workbook.numericCells).toEqual([250, 25.31, 224.69]);
        } else {
          const text = [...(file.body as Buffer).toString("latin1").matchAll(/<([0-9a-f]+)>/gi)]
            .map(([, hex]) => Buffer.from(hex!, "hex").toString("latin1")).join("");
          for (const value of [period.from, "250", "25.31", sample]) expect(text).toContain(value);
        }
      }
    }
  }, 20_000);
});
