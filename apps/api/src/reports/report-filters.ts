import type { ReportOptions, ReportQuery } from "@runwayledger/contracts";
import type { TenantTransaction } from "../tenancy";

const dayMs = 86_400_000;

/** A coarse UTC bound for the database. Exact inclusion is based on the Airport date. */
export function candidateTimes({ from, to }: ReportQuery) {
  return {
    gte: from ? new Date(Date.parse(from) - dayMs) : undefined,
    lt: to ? new Date(Date.parse(to) + 2 * dayMs) : undefined,
  };
}

export function airportReportClock(timezone: string) {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    weekday: "long", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });
  return (at: Date) => {
    const parts = Object.fromEntries(formatter.formatToParts(at).map(({ type, value }) => [type, value]));
    const day = `${parts.year}-${parts.month}-${parts.day}`;
    return {
      day, month: Number(parts.month), hour: Number(parts.hour), weekday: parts.weekday!,
      timestamp: `${day} ${parts.hour}:${parts.minute}:${parts.second}`,
    };
  };
}

export function includesDay(day: string, { from, to }: ReportQuery): boolean {
  return (!from || day >= from) && (!to || day <= to);
}

export async function reportOptions(tx: TenantTransaction, airportId: string): Promise<ReportOptions> {
  // Retired records still identify historical Movements.
  const operators = await tx.operator.findMany({
    where: { airportId }, select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  const runways = await tx.runway.findMany({
    where: { airportId }, select: { id: true, designator: true }, orderBy: { designator: "asc" },
  });
  return { operators, runways };
}
