import type { TenantTransaction } from "../tenancy";

export async function recordPendingInvoice(tx: TenantTransaction, airportId: string, movementId: string, happenedAt: Date) {
  const movement = await tx.movement.findUniqueOrThrow({
    where: { airportId_id: { airportId, id: movementId } },
    select: {
      aircraft: { select: { aircraftType: { select: { mtowKg: true } } } },
      operator: { select: { billingCurrency: true } },
      airport: { select: { vatRateBasisPoints: true } },
    },
  });
  return tx.invoice.create({
    data: {
      airportId, movementId, happenedAt, currency: movement.operator.billingCurrency,
      mtowKg: movement.aircraft.aircraftType.mtowKg, vatRateBasisPoints: movement.airport.vatRateBasisPoints,
    },
    select: { id: true },
  });
}
