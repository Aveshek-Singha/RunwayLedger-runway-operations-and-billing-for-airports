import type { Prisma } from "../generated/prisma/client";
import type { TenantTransaction } from "../tenancy";

export function occupiedStands(tx: TenantTransaction, airportId: string, filter?: Prisma.MovementEntryWhereInput) {
  return tx.movementEntry.findMany({
    where: {
      airportId,
      standId: { not: null },
      AND: filter,
      OR: [
        {
          state: "on_stand",
          movement: {
            OR: [
              { pairedDeparture: null },
              { pairedDeparture: { entries: { none: { state: "departed" } } } },
            ],
          },
        },
        {
          state: "takeoff_requested",
          movement: { arrivalId: null, entries: { none: { state: "departed" } } },
        },
      ],
    },
    select: { standId: true, movement: { select: { aircraftId: true } } },
  });
}
