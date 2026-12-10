import type { Prisma } from "../generated/prisma/client";

export const movementDetails = {
  id: true, flightNumber: true, route: true, passengers: true, cargoKg: true, priority: true, emergency: true,
  aircraft: { select: { id: true, registration: true } },
  operator: { select: { id: true, name: true } },
} satisfies Prisma.MovementSelect;
export const locationDetails = { select: { id: true, designator: true } };
export const entryDetails = {
  sequence: true, state: true, actorId: true, occurredAt: true, runway: locationDetails, stand: locationDetails, delayReason: true,
} satisfies Prisma.MovementEntrySelect;

export const movementHistory = {
  select: entryDetails, orderBy: { sequence: "asc" },
} satisfies Prisma.MovementEntryFindManyArgs;
