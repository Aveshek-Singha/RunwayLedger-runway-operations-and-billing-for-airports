import type { INestApplication } from "@nestjs/common";
import type { Aircraft, Airport, AirportMember, DraftInvoice, Operator } from "@runwayledger/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { InvoiceJobs } from "./invoice-jobs";
import { ConfigurationClock } from "../runway-configuration/configuration-clock";
import { PrismaService } from "../prisma/prisma.service";
import { TenantDatabase } from "../tenancy";
import { INVOICE_PRICING_QUEUE } from "./pricing-queue";
import {
  addAirportAdmin, type Agent, bootApp, createAirport, ORIGIN, PASSWORD, signIn, signInAsNewSuperAdmin, testEmail,
} from "../test/http";

/**
 * Ticket #15: recording a departure produces exactly one draft Invoice carrying the Parking
 * charges for the stay, priced by the Tariff version in force at the departure.
 */
describe.skipIf(!process.env.DATABASE_URL)("Departure draft Invoices", () => {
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
  let invoiceJobs: InvoiceJobs;
  let database: TenantDatabase;
  let prisma: PrismaService;

  const airportPath = () => `/airports/${airport.id}`;
  const arrivalsPath = () => `${airportPath()}/arrivals`;
  const departuresPath = () => `${airportPath()}/departures`;
  const invoicesPath = () => `${airportPath()}/invoices`;

  const configure = (resource: string, input: object) =>
    admin.post(`${airportPath()}/${resource}`).set("Origin", ORIGIN).send(input);

  beforeAll(async () => {
    app = await bootApp([], (builder) => builder.overrideProvider(ConfigurationClock).useValue({ now: () => now }));
    invoiceJobs = app.get(InvoiceJobs);
    database = app.get(TenantDatabase);
    prisma = app.get(PrismaService);
    superAdmin = await signInAsNewSuperAdmin(app);
    const response = await superAdmin.post("/aircraft-types").set("Origin", ORIGIN)
      .send({ icaoCode: "QARW", category: "Test aircraft", mtowKg: 20000, seats: 80 }).expect(201);
    aircraftTypeId = response.body.id;
  });

  beforeEach(async () => {
    now = new Date("2030-01-07T02:00:00.000Z"); // Monday at 08:00 at the Airport.
    airport = await createAirport(superAdmin);
    const adminEmail = testEmail("departure-admin");
    await addAirportAdmin(superAdmin, airport.id, adminEmail);
    admin = await signIn(app, adminEmail);
    const atcEmail = testEmail("departure-atc");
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
      registration: "TST-DEP", aircraftTypeId, operatorId: operator.id,
    }).expect(201);
    aircraft = aircraftResponse.body;
  });

  afterAll(async () => { await app?.close(); });

  async function finance() {
    const email = testEmail("departure-finance");
    await configure("members", {
      name: "Departure Finance", email, password: PASSWORD, role: "finance",
    }).expect(201);
    return signIn(app, email);
  }

  async function setupInfrastructure() {
    const { body: runway } = await configure("runways", { designator: "09/27", status: "open" }).expect(201);
    const { body: stand } = await configure("stands", { designator: "A01" }).expect(201);
    // Open every day of the week, so a test may move the clock to another local day.
    await admin.put(`${airportPath()}/operating-hours`).set("Origin", ORIGIN)
      .send({
        windows: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
          weekday, opensAt: "00:00", closesAt: "24:00",
        })),
      }).expect(200);
    return { runway, stand };
  }

  /** Lands an aircraft, parks it on a stand, then takes off from it. */
  async function landAndPark(standId: string, runwayId: string) {
    const { body: arrival } = await atc.post(`${arrivalsPath()}/request-landing`).set("Origin", ORIGIN).send({
      flightNumber: "TST101", aircraftId: aircraft.id, operatorId: operator.id,
      route: "domestic", traffic: "passenger", passengers: 52,
    }).expect(201);
    const command = (action: string) => atc.post(`${arrivalsPath()}/${arrival.id}/${action}`).set("Origin", ORIGIN);
    await command("clear-to-land").send({ runwayId }).expect(200);
    await command("record-landing").expect(200);
    await command("assign-stand").send({ standId }).expect(200);
    return arrival;
  }

  /**
   * Waits until the expected number of Invoices have been priced, and returns them.
   * The Invoice row is written in the same transaction as the Movement, but its pricing
   * is filled in by a background job, so the Invoice count alone does not mean the
   * Invoice is a draft yet.
   */
  async function pricedInvoices(money: Agent, expected: number): Promise<DraftInvoice[]> {
    await expect.poll(
      async () => {
        const list = (await money.get(invoicesPath()).expect(200)).body as DraftInvoice[];
        return list.filter((invoice) => invoice.pricing !== null && invoice.status === "draft").length;
      },
      { timeout: 15000, interval: 100 },
    ).toBe(expected);
    return (await money.get(invoicesPath()).expect(200)).body as DraftInvoice[];
  }

  /** The draft Invoice for one Movement, failing the test when it is missing. */
  function draftFor(list: DraftInvoice[], movementId: string): DraftInvoice {
    const draft = list.find((invoice) => invoice.movementId === movementId);
    if (!draft) throw new Error(`No Invoice for Movement ${movementId}`);
    return draft;
  }

  async function takeoff(standId: string, runwayId: string, arrivalId?: string) {
    const { body: departure } = await atc.post(`${departuresPath()}/request-takeoff`).set("Origin", ORIGIN).send({
      details: {
        flightNumber: "TST102", aircraftId: aircraft.id, operatorId: operator.id,
        route: "domestic", traffic: "passenger", passengers: 52,
      },
      parking: arrivalId ? { arrivalId } : { standId },
    }).expect(201);
    const command = (action: string) => atc.post(`${departuresPath()}/${departure.id}/${action}`).set("Origin", ORIGIN);
    const cleared = await command("clear-for-takeoff").send({ runwayId });
    expect(cleared.status, cleared.body?.message).toBe(200);
    await command("record-departure").expect(200);
    return departure;
  }

  it("creates exactly one draft Invoice for a departure with Parking charges", async () => {
    const money = await finance();
    const { runway, stand } = await setupInfrastructure();
    await configure("tariff-versions", {
      effectiveFrom: "2030-01-01", approvedById: atcMember.userId,
      rules: [
        { chargeType: "Stand charge", basis: "perHour", time: "parking", rateMinor: 1000 },
        { chargeType: "Overnight parking", basis: "perParkingNight", rateMinor: 5000 },
        { chargeType: "Departure charge", basis: "flat", rateMinor: 2000, conditions: { direction: "departure" } },
      ],
    }).expect(201);

    const arrival = await landAndPark(stand.id, runway.id);
    now = new Date("2030-01-07T04:00:00.000Z"); // Two hours on stand, same local day.
    const departure = await takeoff(stand.id, runway.id, arrival.id);

    const list = await pricedInvoices(money, 2);
    const draft = draftFor(list, departure.id);
    expect(draft).toMatchObject({
      movementId: departure.id, status: "draft", currency: "BDT",
      // Finance is told which way the Movement went, not just that one happened.
      direction: "departure",
      pricing: {
        lines: [
          { type: "Stand charge", basis: "perHour", quantity: 2, amountMinor: 2000 },
          { type: "Departure charge", basis: "flat", quantity: 1, amountMinor: 2000 },
        ],
        subtotalMinor: 4000, vatMinor: 600, totalMinor: 4600,
      },
    });
  }, 30000);

  it("prices an overnight stay by the Airport's local nights", async () => {
    const money = await finance();
    const { runway, stand } = await setupInfrastructure();
    await configure("tariff-versions", {
      effectiveFrom: "2030-01-01", approvedById: atcMember.userId,
      rules: [
        { chargeType: "Stand charge", basis: "perHour", time: "parking", rateMinor: 1000 },
        { chargeType: "Overnight parking", basis: "perParkingNight", rateMinor: 5000 },
      ],
    }).expect(201);

    const arrival = await landAndPark(stand.id, runway.id);
    now = new Date("2030-01-07T18:30:00.000Z"); // 00:30 local the next day: one local night.
    const departure = await takeoff(stand.id, runway.id, arrival.id);

    const list = await pricedInvoices(money, 2);
    const draft = draftFor(list, departure.id);
    // Parked at 08:00 local on the 7th, departed at 00:30 local on the 8th: 16.5 hours,
    // and one local night.
    expect(draft.pricing?.lines).toEqual([
      { type: "Stand charge", basis: "perHour", quantity: 16.5, rate: { minorUnitsBdt: 1000 }, baseAmountMinor: 16500, amountMinor: 16500 },
      { type: "Overnight parking", basis: "perParkingNight", quantity: 1, rate: { minorUnitsBdt: 5000 }, baseAmountMinor: 5000, amountMinor: 5000 },
    ]);
    expect(draft.pricing?.subtotalMinor).toBe(21500);
  }, 30000);

  it("gives an unpaired departure departure charges but no Parking charge", async () => {
    const money = await finance();
    const { runway, stand } = await setupInfrastructure();
    await configure("tariff-versions", {
      effectiveFrom: "2030-01-01", approvedById: atcMember.userId,
      rules: [
        { chargeType: "Stand charge", basis: "perHour", time: "parking", rateMinor: 1000 },
        { chargeType: "Departure charge", basis: "flat", rateMinor: 2000, conditions: { direction: "departure" } },
      ],
    }).expect(201);

    const departure = await takeoff(stand.id, runway.id);

    const [draft] = await pricedInvoices(money, 1);
    expect(draft).toMatchObject({
      movementId: departure.id, status: "draft",
      pricing: {
        lines: [{ type: "Departure charge", amountMinor: 2000 }],
        subtotalMinor: 2000, vatMinor: 300, totalMinor: 2300,
      },
    });
  }, 30000);

  it("prices a departure with the Tariff version in force at the departure, not the arrival", async () => {
    const money = await finance();
    const { runway, stand } = await setupInfrastructure();
    await configure("tariff-versions", {
      effectiveFrom: "2030-01-01", approvedById: atcMember.userId,
      rules: [
        { chargeType: "Stand charge", basis: "perHour", time: "parking", rateMinor: 1000 },
        { chargeType: "Departure charge", basis: "flat", rateMinor: 2000, conditions: { direction: "departure" } },
      ],
    }).expect(201);
    const arrival = await landAndPark(stand.id, runway.id);
    // The replacement starts on the local day the aircraft departs, so the Arrival
    // and the Departure fall under different Tariff versions.
    await configure("tariff-versions", {
      effectiveFrom: "2030-01-08", approvedById: atcMember.userId,
      rules: [
        { chargeType: "Stand charge", basis: "perHour", time: "parking", rateMinor: 9000 },
        { chargeType: "Departure charge", basis: "flat", rateMinor: 9000, conditions: { direction: "departure" } },
      ],
    }).expect(201);

    now = new Date("2030-01-08T03:00:00.000Z"); // 09:00 local on the 8th: the later version applies.
    const departure = await takeoff(stand.id, runway.id, arrival.id);

    const list = await pricedInvoices(money, 2);
    const draft = draftFor(list, departure.id);
    // The departure is priced by the version in force when it departed, so it carries
    // the later version's rates and not the ones the Arrival was billed under.
    expect(draft.pricing?.lines).toEqual([
      { type: "Stand charge", basis: "perHour", quantity: 25, rate: { minorUnitsBdt: 9000 }, baseAmountMinor: 225000, amountMinor: 225000 },
      { type: "Departure charge", basis: "flat", quantity: 1, rate: { minorUnitsBdt: 9000 }, baseAmountMinor: 9000, amountMinor: 9000 },
    ]);

    // The Arrival keeps the version that was in force when it arrived, so the two
    // drafts are priced by different versions.
    const arrivalDraft = draftFor(list, arrival.id);
    expect(arrivalDraft.tariffVersionId).not.toBe(draft.tariffVersionId);
  }, 30000);

  it("keeps Arrival billing working and bills each Movement once", async () => {
    const money = await finance();
    const { runway, stand } = await setupInfrastructure();
    await configure("tariff-versions", {
      effectiveFrom: "2030-01-01", approvedById: atcMember.userId,
      rules: [
        { chargeType: "Landing charge", basis: "per1000KgMtow", rateMinor: 1000, conditions: { direction: "arrival" } },
        { chargeType: "Departure charge", basis: "flat", rateMinor: 2000, conditions: { direction: "departure" } },
      ],
    }).expect(201);

    const arrival = await landAndPark(stand.id, runway.id);
    const departure = await takeoff(stand.id, runway.id, arrival.id);

    const list = await pricedInvoices(money, 2);
    const arrivalDraft = draftFor(list, arrival.id);
    const departureDraft = draftFor(list, departure.id);
    expect(arrivalDraft.direction).toBe("arrival");
    expect(departureDraft.direction).toBe("departure");
    expect(arrivalDraft.pricing?.lines).toEqual([
      { type: "Landing charge", basis: "per1000KgMtow", quantity: 20, rate: { minorUnitsBdt: 1000 }, baseAmountMinor: 20000, amountMinor: 20000 },
    ]);
    expect(departureDraft.pricing?.lines).toEqual([
      { type: "Departure charge", basis: "flat", quantity: 1, rate: { minorUnitsBdt: 2000 }, baseAmountMinor: 2000, amountMinor: 2000 },
    ]);
  }, 30000);

  it("refuses to record an already departed Movement a second time", async () => {
    const money = await finance();
    const { runway, stand } = await setupInfrastructure();
    await configure("tariff-versions", {
      effectiveFrom: "2030-01-01", approvedById: atcMember.userId,
      rules: [{ chargeType: "Departure charge", basis: "flat", rateMinor: 2000, conditions: { direction: "departure" } }],
    }).expect(201);

    const departure = await takeoff(stand.id, runway.id);
    // Recording the departure again is refused by the Movement state machine.
    await atc.post(`${departuresPath()}/${departure.id}/record-departure`).set("Origin", ORIGIN).expect(409);

    const list = await pricedInvoices(money, 1);
    expect(list.filter((invoice: { movementId: string }) => invoice.movementId === departure.id)).toHaveLength(1);
  }, 30000);

  it("prices the same Invoice once when the pricing job is replayed", async () => {
    const money = await finance();
    const { runway, stand } = await setupInfrastructure();
    await configure("tariff-versions", {
      effectiveFrom: "2030-01-01", approvedById: atcMember.userId,
      rules: [{ chargeType: "Departure charge", basis: "flat", rateMinor: 2000, conditions: { direction: "departure" } }],
    }).expect(201);

    const departure = await takeoff(stand.id, runway.id);
    const list = await pricedInvoices(money, 1);
    const draft = draftFor(list, departure.id);
    expect(draft.pricing?.totalMinor).toBe(2300);

    const matchingJobs = () => prisma.$queryRaw<{ id: string; state: string }[]>`
      SELECT id, state
      FROM pgboss.job
      WHERE name = ${INVOICE_PRICING_QUEUE} AND data ->> 'invoiceId' = ${draft.id}
      ORDER BY created_on, id
    `;
    const jobsBeforeReplay = await matchingJobs();

    // Replay the pricing job for the Invoice that is already priced.
    await database.run(airport.id, (tx) =>
      invoiceJobs.enqueue(tx, { airportId: airport.id, invoiceId: draft.id }));

    // Wait for a second queue row and for that replay to reach a terminal successful state.
    await expect.poll(async () => (await matchingJobs()).length, { timeout: 15000, interval: 100 })
      .toBe(jobsBeforeReplay.length + 1);
    await expect.poll(async () => (await matchingJobs()).at(-1)?.state ?? "pending", { timeout: 15000, interval: 100 })
      .toBe("completed");
    const after = (await money.get(invoicesPath()).expect(200)).body as DraftInvoice[];
    const priced = after.filter((invoice) => invoice.movementId === departure.id);
    expect(priced).toHaveLength(1);
    expect(priced[0]?.pricing?.totalMinor).toBe(2300);
  }, 30000);
});
