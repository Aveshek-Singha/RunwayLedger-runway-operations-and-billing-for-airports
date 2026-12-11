import { createHash } from "node:crypto";
import type { INestApplicationContext } from "@nestjs/common";
import type { AirportRole } from "@runwayledger/contracts";
import { type Auth, AuthService } from "../auth";
import { lockAirport } from "../arrivals/movement-locks";
import type { MovementState } from "../generated/prisma/client";
import { priceMovement, type TariffRule } from "../pricing/pricing-engine";
import { PrismaService } from "../prisma/prisma.service";
import { TenantDatabase, type TenantTransaction } from "../tenancy";
import { demoAirportMetadata, demoAirports, demoRoles } from "./demo-airports";

const seedDate = "2026-11-16";
const timezone = "Asia/Dhaka";
const vatRateBasisPoints = 1500;
const bdtPerUsd = "125";
const rules = [
  { chargeType: "Landing charge", basis: "flat", rateMinor: 10000, conditions: { direction: "arrival" } },
  { chargeType: "Parking charge", basis: "perHour", time: "parking", rateMinor: 5000, conditions: { direction: "departure" } },
] satisfies TariffRule[];

function at(time: string) {
  return new Date(`${seedDate}T${time}:00+06:00`);
}

function demoId(key: string) {
  const hash = createHash("sha256").update(`runwayledger-demo:${key}`).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

/** Provision the two sample Airports. Existing application data is never replaced. */
export async function seedDemo(app: INestApplicationContext, password: string): Promise<void> {
  const prisma = app.get(PrismaService);
  const database = app.get(TenantDatabase);
  const auth = app.get<AuthService<Auth>>(AuthService).instance;
  const aircraftType = await prisma.aircraftType.upsert({
    where: { icaoCode: "QDEM" }, update: {},
    create: { icaoCode: "QDEM", category: "Demo passenger aircraft", seats: 75, mtowKg: 22000 },
  });
  for (const { id: airportId, iataCode, icaoCode, name } of demoAirports) {
    await prisma.organization.upsert({
      where: { id: airportId }, update: {},
      create: { id: airportId, iataCode, icaoCode, name, slug: `demo-${iataCode.toLowerCase()}`,
        timezone, baseCurrency: "BDT", vatRateBasisPoints },
    });

    const members: (DemoActor & { organizationId: string; role: AirportRole })[] = [];
    for (const { email, role } of demoRoles(iataCode)) {
      const id = demoId(email);
      const name = `${iataCode} demo ${role.replaceAll("_", " ")}`;
      const existing = await prisma.user.findUnique({ where: { id }, select: { email: true, role: true } });
      if (existing && (existing.email !== email || existing.role !== "user")) {
        throw new Error(`Reserved demo user has unexpected details: ${email}`);
      }
      if (!existing) {
        const hash = await (await auth.$context).password.hash(password);
        await prisma.user.upsert({
          where: { id }, update: {},
          create: { id, email, name, role: "user", accounts: {
            create: { accountId: id, providerId: "credential", password: hash },
          } },
        });
      }
      members.push({ userId: id, organizationId: airportId, role, name });
    }

    await database.run(airportId, async (tx) => {
      await lockAirport(tx, airportId);
      const tariffId = demoId(`${iataCode}:tariff`);
      if (await tx.tariffVersion.findUnique({ where: { id: tariffId }, select: { id: true } })) return;
      const admin = members.find(({ role }) => role === "airport_admin")!;
      const atc = members.find(({ role }) => role === "atc")!;
      const finance = members.find(({ role }) => role === "finance")!;
      await tx.member.createMany({ data: members.map(({ name: _, ...member }) => member) });
      await seedHistory(tx, { airportId, iataCode, tariffId, aircraftTypeId: aircraftType.id, mtowKg: aircraftType.mtowKg, admin, atc, finance });
    });
    await prisma.organization.update({ where: { id: airportId }, data: { metadata: demoAirportMetadata } });
  }
}

type DemoActor = { userId: string; name: string };

async function seedHistory(tx: TenantTransaction, input: {
  airportId: string; iataCode: string; tariffId: string; aircraftTypeId: string; mtowKg: number;
  admin: DemoActor; atc: DemoActor; finance: DemoActor;
}) {
  const { airportId, iataCode, tariffId, aircraftTypeId, mtowKg, admin, atc, finance } = input;
  const runway = await tx.runway.create({ data: { airportId, designator: "17/35" } });
  await tx.runwayStatusChange.create({
    data: { airportId, runwayId: runway.id, revision: 1, status: "open", changedAt: at("00:00") },
  });
  const stand = await tx.stand.create({ data: { airportId, designator: "A01" } });
  const departureStand = await tx.stand.create({ data: { airportId, designator: "A02" } });
  await tx.airportOperatingHours.create({
    data: { airportId, windows: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, opensAt: "00:00", closesAt: "24:00" })) },
  });
  const effectiveDate = new Date(seedDate);
  await tx.tariffVersion.create({
    data: { id: tariffId, airportId, effectiveFrom: effectiveDate, rules,
      approvedById: admin.userId, approvedByName: admin.name, usedAt: at("09:00") },
  });
  await tx.exchangeRate.create({ data: { airportId, effectiveDate, bdtPerUsd, recordedAt: at("00:00") } });

  async function aircraft(route: "domestic" | "international", suffix: number) {
    const domestic = route === "domestic";
    const operator = await tx.operator.create({ data: {
      airportId, name: domestic ? "Demo Domestic" : "Demo International", icaoCode: domestic ? "QDD" : "QDI",
      type: route, billingCurrency: domestic ? "BDT" : "USD", billingContact: "billing@demo.runwayledger.example",
    } });
    return tx.aircraft.create({ data: {
      airportId, aircraftTypeId, operatorId: operator.id, registration: `DEMO-${iataCode}-${suffix}`,
    } });
  }

  const domestic = await aircraft("domestic", 1);
  const international = await aircraft("international", 2);

  async function movement(aircraft: typeof domestic, number: number, route: "domestic" | "international",
    direction: "arrival" | "departure", entries: { state: MovementState; time: string; runway?: boolean; stand?: boolean }[]) {
    const row = await tx.movement.create({
      data: { airportId, aircraftId: aircraft.id, operatorId: aircraft.operatorId, flightNumber: `${iataCode}${number}`,
        direction, route, passengers: 42 },
    });
    await tx.movementEntry.createMany({ data: entries.map(({ state, time, runway: onRunway, stand: onStand }, index) => ({
      airportId, movementId: row.id, state, sequence: index + 1, occurredAt: at(time), actorId: atc.userId,
      runwayId: onRunway ? runway.id : null, standId: onStand ? (direction === "arrival" ? stand.id : departureStand.id) : null,
      delayReason: state === "holding" ? "runway_occupied" : null,
    })) });
    return row.id;
  }

  const arrival = await movement(domestic, 101, "domestic", "arrival", [
    { state: "landing_requested", time: "08:45" }, { state: "holding", time: "08:50" },
    { state: "cleared_to_land", time: "08:55", runway: true }, { state: "landed", time: "09:00", runway: true },
    { state: "on_stand", time: "09:05", runway: true, stand: true },
  ]);
  const departure = await movement(international, 201, "international", "departure", [
    { state: "takeoff_requested", time: "09:15", stand: true },
    { state: "cleared_for_takeoff", time: "10:10", runway: true, stand: true },
    { state: "departed", time: "10:15", runway: true, stand: true },
  ]);
  await movement(international, 202, "international", "arrival", [
    { state: "landing_requested", time: "10:25" }, { state: "holding", time: "10:30" },
  ]);

  const issuedAt = at("12:00");
  const facts = { traffic: "passenger", passengers: 42, cargoKg: 0, mtowKg, priority: false, emergency: false } as const;
  const landingTime = at("09:00");
  const departureTime = at("10:15");
  const landing = await tx.invoice.create({ data: {
    airportId, movementId: arrival, currency: "BDT", happenedAt: landingTime, mtowKg, vatRateBasisPoints,
    tariffVersionId: tariffId, invoiceNumber: 1, issuedAt, issuedById: finance.userId, issuedByName: finance.name,
    pricing: priceMovement({ currency: "BDT", rules, airportTimeZone: timezone, vatRateBps: vatRateBasisPoints, movement: {
      ...facts, happenedAt: landingTime, direction: "arrival", route: "domestic", holdingMinutes: 5,
    } }),
  } });
  const takeoff = await tx.invoice.create({ data: {
    airportId, movementId: departure, currency: "USD", happenedAt: departureTime, mtowKg, vatRateBasisPoints,
    tariffVersionId: tariffId, invoiceNumber: 2, issuedAt, issuedById: finance.userId, issuedByName: finance.name,
    bdtPerUsd, exchangeRateEffectiveDate: effectiveDate,
    pricing: priceMovement({ currency: "USD", bdtPerUsd, rules, airportTimeZone: timezone, vatRateBps: vatRateBasisPoints, movement: {
      ...facts, happenedAt: departureTime, direction: "departure", route: "international", parkingStartedAt: at("09:15"),
    } }),
  } });
  await tx.creditNote.create({
    data: { airportId, invoiceId: takeoff.id, creditNoteNumber: 1, amountMinor: 8n,
      issuedAt: at("13:00"), issuedById: finance.userId, reason: "Demo handling adjustment" },
  });
  await tx.payment.create({
    data: { airportId, invoiceId: landing.id, amountMinor: 2500n, method: "Bank transfer",
      reference: `DEMO-${iataCode}-001`, recordedAt: at("13:30"), recordedById: finance.userId },
  });
}
