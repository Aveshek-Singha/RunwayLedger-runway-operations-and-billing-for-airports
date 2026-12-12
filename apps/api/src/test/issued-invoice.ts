import type { INestApplication } from "@nestjs/common";
import { TenantDatabase } from "../tenancy";
import { addAirportAdmin, type Agent, createAirport, ORIGIN, PASSWORD, signIn, testEmail } from "./http";

export async function issuedInvoice(app: INestApplication, superAdmin: Agent, aircraftTypeId: string) {
  const airport = await createAirport(superAdmin, { vatRateBasisPoints: 0 });
  const airportId = airport.id;
  const adminEmail = testEmail("billing-admin");
  const actor = await addAirportAdmin(superAdmin, airportId, adminEmail);
  const admin = await signIn(app, adminEmail);
  const email = testEmail("billing-finance");
  await admin.post(`/airports/${airportId}/members`).set("Origin", ORIGIN)
    .send({ email, role: "finance", name: "Test Finance", password: PASSWORD }).expect(201);
  const money = await signIn(app, email);
  const now = new Date();
  const invoice = await app.get(TenantDatabase).run(airportId, async (tx) => {
    const operator = await tx.operator.create({ data: {
      airportId, name: "Test Operator", icaoCode: "QBI", type: "domestic", billingCurrency: "BDT",
      billingContact: "billing@example.test",
    } });
    const aircraft = await tx.aircraft.create({ data: {
      airportId, aircraftTypeId, operatorId: operator.id, registration: "TST-BIL",
    } });
    const movement = await tx.movement.create({ data: {
      airportId, aircraftId: aircraft.id, operatorId: operator.id, direction: "arrival", route: "domestic",
      flightNumber: "TST301", passengers: 10,
    } });
    const tariff = await tx.tariffVersion.create({ data: {
      airportId, effectiveFrom: new Date("2026-01-01"), approvedById: actor.userId,
      approvedByName: "Test Admin", rules: [{ chargeType: "Landing charge", basis: "flat", rateMinor: 10000 }],
    } });
    return tx.invoice.create({ data: {
      airportId, movementId: movement.id, tariffVersionId: tariff.id, happenedAt: now, currency: "BDT", mtowKg: 20000,
      vatRateBasisPoints: 0, invoiceNumber: 1, issuedAt: now, issuedById: actor.userId, issuedByName: "Test Admin",
      pricing: {
        currency: "BDT", subtotalMinor: 10000, vatMinor: 0, totalMinor: 10000,
        lines: [{ type: "Landing charge", basis: "flat", quantity: 1, rate: { minorUnitsBdt: 10000 },
          baseAmountMinor: 10000, amountMinor: 10000 }],
      },
    } });
  });
  const invoicesPath = `/airports/${airportId}/invoices`;
  return { airportId, invoiceId: invoice.id, money, email, invoicesPath, invoicePath: `${invoicesPath}/${invoice.id}` };
}
