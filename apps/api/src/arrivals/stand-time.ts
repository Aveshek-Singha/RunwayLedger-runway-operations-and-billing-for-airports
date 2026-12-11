import type { Prisma } from "../generated/prisma/client";

/**
 * The Movement's latest uncorrected moment on a stand. Operations uses it to report
 * time on stand and Billing uses it to price a departure's Parking, so both read the
 * same entry and the two stay calculations cannot drift apart.
 */
export const parkedEntries = {
  where: { state: "on_stand", correctionField: null },
  orderBy: { sequence: "desc" },
  take: 1,
} satisfies Prisma.MovementEntryFindManyArgs;

/**
 * When a Movement reached a stand. The latest uncorrected `on_stand` entry wins, so a
 * corrected entry never moves the reported stay.
 */
export function latestStandTime(
  entries: readonly { occurredAt: Date }[] | undefined,
): Date | null {
  return entries?.[0]?.occurredAt ?? null;
}
