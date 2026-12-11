import type { TenantTransaction } from "../tenancy";

/**
 * Records the pending Invoice for a completed Movement (#15). The Invoice starts out
 * unpriced: the pricing job fills it in with the Tariff version in force at the Movement.
 * One Invoice per Movement: the unique (airport_id, movement_id) index makes a repeated
 * completion a no-op rather than a second Invoice.
 */
export async function recordPendingInvoice(
  tx: TenantTransaction,
  airportId: string,
  movementId: string,
  happenedAt: Date,
) {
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
