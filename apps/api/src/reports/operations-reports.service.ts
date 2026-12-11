import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import type { AirportReport, Arrival, Departure, OperationsReportKind, ReportOptions, ReportQuery } from "@runwayledger/contracts";
import { ArrivalsService } from "../arrivals/arrivals.service";
import { DeparturesService } from "../arrivals/departures.service";
import { liveQueue } from "../arrivals/live-queue";
import type { MovementState, Prisma } from "../generated/prisma/client";
import { TenantDatabase, type TenantTransaction } from "../tenancy";
import { airportReportClock, candidateTimes, includesDay } from "./report-filters";

const completedStates = ["landed", "departed"] as const;
const movementIdentity = {
  id: true, flightNumber: true, direction: true,
  aircraft: { select: { registration: true } }, operator: { select: { name: true } },
} satisfies Prisma.MovementSelect;

export const movementColumns = ["Movement", "Direction", "Aircraft", "Operator"];
type MovementIdentity = Prisma.MovementGetPayload<{ select: typeof movementIdentity }>;

function movementCells(movement: Pick<MovementIdentity, "flightNumber" | "aircraft" | "operator"> & { direction: "arrival" | "departure" }) {
  return [
    movement.flightNumber, movement.direction === "arrival" ? "Arrival" : "Departure",
    movement.aircraft.registration, movement.operator.name,
  ];
}

async function airportTimezone(tx: TenantTransaction, airportId: string) {
  const airport = await tx.organization.findUnique({ where: { id: airportId }, select: { timezone: true } });
  if (!airport) throw new NotFoundException("Airport not found");
  return airport.timezone;
}

@Injectable()
export class OperationsReportsService {
  constructor(
    private readonly database: TenantDatabase,
    private readonly arrivals: ArrivalsService,
    private readonly departures: DeparturesService,
  ) {}

  get(airportId: string, kind: OperationsReportKind, query: ReportQuery): Promise<AirportReport> {
    switch (kind) {
      case "live-queue": return this.queue(airportId, query);
      case "holding": return this.holding(airportId, query);
      case "movements": return this.completed(airportId, query);
      case "clearances": return this.clearances(airportId, query);
      case "peak-traffic": return this.peakTraffic(airportId, query);
    }
  }

  options(airportId: string): Promise<ReportOptions> {
    return this.database.run(airportId, async (tx) => {
      // Retired records still identify historical Movements.
      const operators = await tx.operator.findMany({
        where: { airportId }, select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }],
      });
      const runways = await tx.runway.findMany({
        where: { airportId }, select: { id: true, designator: true }, orderBy: { designator: "asc" },
      });
      return { operators, runways };
    });
  }

  async queue(airportId: string, query: ReportQuery): Promise<AirportReport> {
    if (query.runwayId) throw new BadRequestException("Waiting Movements do not have an assigned runway");
    const [timezone, { landing, takeoff }] = await Promise.all([
      this.database.run(airportId, (tx) => airportTimezone(tx, airportId)),
      liveQueue(airportId, this.arrivals, this.departures),
    ]);
    const local = airportReportClock(timezone);
    function rows(movements: (Arrival | Departure)[], direction: "arrival" | "departure") {
      return movements.flatMap((movement) => {
        const at = local(new Date(movement.requestedAt));
        if (!includesDay(at.day, query) || (query.operatorId && movement.operator.id !== query.operatorId)) return [];
        const state = movement.latestEntry.state;
        const label = state === "holding" ? "Holding" : state === "waiting_at_stand" ? "Waiting at stand" : "Requested";
        return [[...movementCells({ ...movement, direction }), label, at.timestamp,
          "holdingMinutes" in movement ? movement.holdingMinutes : movement.waitingMinutes,
          movement.latestEntry.delayReason]];
      });
    }
    return {
      title: "Live clearance queue", timezone,
      tables: [{
        title: "Awaiting clearance",
        columns: [...movementColumns, "State", "Requested (Airport time)", "Delay minutes", "Delay reason"],
        rows: [...rows(landing, "arrival"), ...rows(takeoff, "departure")],
      }],
    };
  }

  completed(airportId: string, query: ReportQuery): Promise<AirportReport> {
    return this.database.run(airportId, async (tx) => {
      const { timezone, entries } = await reportEvents(tx, airportId, query, completedStates);
      const rows = entries.map(({ local, runway, movement }) =>
        [...movementCells(movement), runway?.designator ?? null, local.timestamp]);
      return {
        title: "Aircraft Movement report", timezone,
        tables: [{ title: "Completed Movements", columns: [...movementColumns, "Runway", "Completed (Airport time)"], rows }],
      };
    });
  }

  holding(airportId: string, query: ReportQuery): Promise<AirportReport> {
    return this.database.run(airportId, async (tx) => {
      const { timezone, entries } = await reportEvents(tx, airportId, query, ["cleared_to_land"]);
      const held = entries.flatMap((entry) => {
        const delay = waitBeforeClearance(entry);
        return delay ? [delay.minutes] : [];
      });
      const average = held.length ? reportMinutes(held.reduce((sum, minutes) => sum + minutes, 0) / held.length) : null;
      return {
        title: "Average holding before landing clearance", timezone,
        tables: [{ title: "Arrival holding", columns: ["Held Arrivals", "Average minutes"], rows: [[held.length, average]] }],
      };
    });
  }

  clearances(airportId: string, query: ReportQuery): Promise<AirportReport> {
    return this.database.run(airportId, async (tx) => {
      const { timezone, entries } = await reportEvents(tx, airportId, query, ["cleared_to_land", "cleared_for_takeoff"]);
      const actors = await tx.user.findMany({
        where: { id: { in: [...new Set(entries.map(({ actorId }) => actorId))] } },
        select: { id: true, name: true },
      });
      const names = new Map(actors.map(({ id, name }) => [id, name]));
      return {
        title: "Landing and take-off clearances", timezone,
        tables: [{
          title: "Clearance activity",
          columns: [...movementColumns, "Runway", "Cleared (Airport time)", "Cleared by", "Delay minutes", "Delay reason"],
          rows: entries.map((entry) => {
            const delay = waitBeforeClearance(entry);
            return [...movementCells(entry.movement), entry.runway?.designator ?? null, entry.local.timestamp,
              names.get(entry.actorId) ?? entry.actorId, reportMinutes(delay?.minutes ?? 0), delay?.reason ?? null];
          }),
        }],
      };
    });
  }

  peakTraffic(airportId: string, query: ReportQuery): Promise<AirportReport> {
    return this.database.run(airportId, async (tx) => {
      const { timezone, entries } = await reportEvents(tx, airportId, query, completedStates);
      const hours = Array.from({ length: 24 }, (_, hour) => `${String(hour).padStart(2, "0")}:00`);
      const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
      // April starts Summer. Each season spans two local calendar months.
      const seasons = ["Summer", "Monsoon", "Autumn", "Late Autumn", "Winter", "Spring"];
      return {
        title: "Peak traffic analysis", timezone,
        tables: [
          trafficBuckets("By hour", "Hour (Airport time)", hours, entries.map(({ local }) => hours[local.hour]!)),
          trafficBuckets("By weekday", "Weekday", weekdays, entries.map(({ local }) => local.weekday)),
          trafficBuckets("By season", "Bengali season", seasons,
            entries.map(({ local }) => seasons[Math.floor(((local.month + 8) % 12) / 2)]!)),
        ],
      };
    });
  }
}

function trafficBuckets(title: string, unit: string, labels: string[], values: string[]) {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return {
    title, columns: [unit, "Movements"],
    rows: labels.flatMap((label) => {
      const count = counts.get(label);
      return count === undefined ? [] : [[label, count]];
    }),
  };
}

async function reportEvents(tx: TenantTransaction, airportId: string, query: ReportQuery, states: readonly MovementState[]) {
  const timezone = await airportTimezone(tx, airportId);
  const local = airportReportClock(timezone);
  const entries = await tx.movementEntry.findMany({
    where: {
      airportId, correctionField: null, state: { in: [...states] },
      occurredAt: candidateTimes(query), runwayId: query.runwayId, movement: { operatorId: query.operatorId },
    },
    select: {
      occurredAt: true, actorId: true, runway: { select: { designator: true } },
      movement: {
        select: {
          ...movementIdentity,
          entries: {
            where: { correctionField: null, state: { in: ["holding", "waiting_at_stand"] } },
            select: { occurredAt: true, delayReason: true },
            orderBy: { sequence: "asc" },
          },
        },
      },
    },
    orderBy: [{ occurredAt: "asc" }, { movementId: "asc" }],
  });
  return {
    timezone,
    entries: entries.flatMap((entry) => {
      const at = local(entry.occurredAt);
      return includesDay(at.day, query) ? [{ ...entry, local: at }] : [];
    }),
  };
}

type ReportEvent = Awaited<ReturnType<typeof reportEvents>>["entries"][number];

function waitBeforeClearance(entry: ReportEvent) {
  const waits = entry.movement.entries;
  const first = waits[0];
  if (!first) return null;
  return {
    minutes: Math.max(0, entry.occurredAt.getTime() - first.occurredAt.getTime()) / 60_000,
    reason: waits.at(-1)?.delayReason ?? null,
  };
}

function reportMinutes(minutes: number) {
  return Math.round(minutes * 100) / 100;
}
