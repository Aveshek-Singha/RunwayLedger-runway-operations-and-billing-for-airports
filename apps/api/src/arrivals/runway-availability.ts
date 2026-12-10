import { type ArrivalRunway, setOperatingHoursSchema } from "@runwayledger/contracts";
import type { TenantTransaction } from "../tenancy";

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function operatingHoursIssue(windows: unknown, at: Date, timezone: string): string | null {
  if (windows === undefined) return "Airport operating hours are not configured";
  const { windows: schedule } = setOperatingHoursSchema.parse({ windows });
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? "";
  const weekday = weekdays.indexOf(part("weekday")) + 1;
  const time = `${part("hour")}:${part("minute")}`;
  return schedule.some((window) => window.weekday === weekday && window.opensAt <= time && time < window.closesAt)
    ? null
    : "outside Airport operating hours";
}

export async function runwayOptions(
  tx: TenantTransaction, airportId: string, at: Date, timezone: string, runwayId?: string,
): Promise<ArrivalRunway[]> {
  const runways = await tx.runway.findMany({
    where: { airportId, retiredAt: null, id: runwayId },
    select: {
      id: true, designator: true,
      statusChanges: { orderBy: { revision: "desc" }, take: 1, select: { status: true } },
    },
    orderBy: { designator: "asc" },
  });
  const schedule = await tx.airportOperatingHours.findFirst({
    where: { airportId, retiredAt: null }, select: { windows: true },
  });
  const occupied = await tx.movementEntry.findMany({
    where: {
      airportId, state: "cleared_to_land", runwayId: runwayId ?? { not: null },
      movement: { entries: { none: { state: "landed" } } },
    },
    select: { runwayId: true },
    distinct: ["runwayId"],
  });
  const hoursIssue = operatingHoursIssue(schedule?.windows, at, timezone);
  const occupiedIds = new Set(occupied.map((entry) => entry.runwayId));

  return runways.map(({ id, designator, statusChanges: [change] }) => {
    let unavailableReason = hoursIssue;
    if (!change) unavailableReason = "runway status is missing";
    else if (change.status === "closed") unavailableReason = "closed";
    else if (change.status === "maintenance") unavailableReason = "under maintenance";
    else if (!hoursIssue && occupiedIds.has(id)) unavailableReason = "occupied by a cleared Movement";
    return { id, designator, unavailableReason };
  });
}
