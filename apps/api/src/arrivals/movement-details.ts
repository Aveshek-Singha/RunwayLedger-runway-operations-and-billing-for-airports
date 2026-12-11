import type { Prisma } from "../generated/prisma/client";

export const movementDetails = {
  id: true, flightNumber: true, route: true, passengers: true, cargoKg: true, priority: true, emergency: true,
  aircraft: { select: { id: true, registration: true } },
  operator: { select: { id: true, name: true } },
} satisfies Prisma.MovementSelect;
export const locationDetails = { select: { id: true, designator: true } };
export const entryDetails = {
  sequence: true, state: true, actorId: true, occurredAt: true, runway: locationDetails, stand: locationDetails, delayReason: true,
  correctionField: true, correctionOldValue: true, correctionNewValue: true, correctionReason: true,
} satisfies Prisma.MovementEntrySelect;

export const movementHistory = {
  select: entryDetails, orderBy: { sequence: "asc" },
} satisfies Prisma.MovementEntryFindManyArgs;

export function correctedMovementMeasures(
  movement: Pick<Prisma.MovementGetPayload<{ select: typeof movementDetails }>, "passengers" | "cargoKg">,
  entries: readonly Pick<Prisma.MovementEntryGetPayload<{ select: typeof entryDetails }>, "correctionField" | "correctionNewValue">[],
) {
  let passengers = movement.passengers;
  let cargoKg = movement.cargoKg;
  for (const entry of entries) {
    if (!entry.correctionField) continue;
    if (typeof entry.correctionNewValue !== "number") throw new Error("Movement correction values must be numeric");
    if (entry.correctionField === "passengers") passengers = entry.correctionNewValue;
    else cargoKg = entry.correctionNewValue;
  }
  return { passengers, cargoKg };
}
