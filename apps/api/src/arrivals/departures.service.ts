import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import {
  type Departure, type DepartureOperations, DEPARTURE_STATE_LABELS, type DepartureState, type RequestTakeoffInput, type WaitAtStandInput,
} from "@runwayledger/contracts";
import type { Prisma } from "../generated/prisma/client";
import { InvoiceJobs } from "../invoices/invoice-jobs";
import { recordPendingInvoice } from "../invoices/movement-invoice";
import { ConfigurationClock } from "../runway-configuration/configuration-clock";
import { TenantDatabase, type TenantTransaction } from "../tenancy";
import { LiveBoardSocket } from "./live-board-socket";
import { correctedMovementMeasures, entryDetails, locationDetails, movementDetails, movementHistory } from "./movement-details";
import { lockAirport } from "./movement-locks";
import { requireAvailableRunway, runwayOptions } from "./runway-availability";
import { occupiedStands } from "./stand-occupancy";

const parkedEntries = {
  where: { state: "on_stand", correctionField: null },
  select: { occurredAt: true, stand: locationDetails },
  orderBy: { sequence: "desc" },
  take: 1,
} satisfies Prisma.MovementEntryFindManyArgs;
const departureDetails = { ...movementDetails, arrivalId: true } satisfies Prisma.MovementSelect;
const departureWithHistory = {
  ...departureDetails, entries: movementHistory,
  arrival: { select: { entries: parkedEntries } },
} satisfies Prisma.MovementSelect;

type DepartureDetails = Prisma.MovementGetPayload<{ select: typeof departureDetails }>;
type EntryDetails = Prisma.MovementEntryGetPayload<{ select: typeof entryDetails }>;

function isDepartureState(state: string): state is DepartureState {
  return Object.hasOwn(DEPARTURE_STATE_LABELS, state);
}

function minutesBetween(start: Date, end: Date): number {
  return Math.max(0, end.getTime() - start.getTime()) / 60_000;
}

function toDeparture(movement: DepartureDetails, entries: EntryDetails[], parkedAt: Date | null, now: Date): Departure {
  const first = entries[0];
  const latest = [...entries].reverse().find((entry) => !entry.correctionField);
  if (!first || !latest || !isDepartureState(latest.state)) throw new Error("Invalid Departure Movement state");
  const firstWait = entries.find((entry) => entry.state === "waiting_at_stand");
  const clearance = entries.find((entry) => entry.state === "cleared_for_takeoff");
  const leftStandAt = latest.state === "departed" ? latest.occurredAt : now;
  return {
    ...movement, ...correctedMovementMeasures(movement, entries), requestedAt: first.occurredAt.toISOString(),
    waitingMinutes: firstWait ? minutesBetween(firstWait.occurredAt, clearance?.occurredAt ?? now) : 0,
    timeOnStandMinutes: parkedAt ? minutesBetween(parkedAt, leftStandAt) : null,
    latestEntry: {
      state: latest.state, sequence: latest.sequence, actorId: latest.actorId, occurredAt: latest.occurredAt.toISOString(),
      runway: latest.runway, stand: latest.stand, delayReason: latest.delayReason,
    },
  };
}

@Injectable()
export class DeparturesService {
  constructor(
    private readonly database: TenantDatabase,
    private readonly clock: ConfigurationClock,
    private readonly liveBoard: LiveBoardSocket,
    private readonly invoiceJobs: InvoiceJobs,
  ) {}

  takeoffQueue(airportId: string): Promise<Departure[]> {
    return this.database.run(airportId, (tx) => this.departures(tx, airportId, ["cleared_for_takeoff", "departed"]));
  }

  operations(airportId: string): Promise<DepartureOperations> {
    return this.database.run(airportId, async (tx) => {
      const movements = await this.departures(tx, airportId, ["departed"]);
      const parked = await tx.movement.findMany({
        where: {
          airportId, direction: "arrival", pairedDeparture: null, entries: { some: { state: "on_stand" } },
          aircraft: { retiredAt: null, operator: { retiredAt: null } },
        },
        select: {
          id: true, flightNumber: true, aircraft: {
            select: { id: true, registration: true, operator: movementDetails.operator },
          },
          entries: parkedEntries,
        },
        orderBy: { flightNumber: "asc" },
      });
      const parkedArrivals = parked.flatMap(({ entries: [parkedEntry], aircraft: { operator, ...aircraft }, ...arrival }) =>
        parkedEntry?.stand ? [{ ...arrival, aircraft, operator, stand: parkedEntry.stand }] : [],
      );
      return { movements, parkedArrivals };
    });
  }

  private async departures(tx: TenantTransaction, airportId: string, exclude: DepartureState[]): Promise<Departure[]> {
    const rows = await tx.movement.findMany({
      where: { airportId, direction: "departure", entries: { none: { state: { in: exclude } } } },
      select: departureWithHistory,
      orderBy: { id: "asc" },
    });
    const now = this.clock.now();
    return rows.map(({ entries, arrival, ...movement }) =>
      toDeparture(movement, entries, arrival?.entries[0]?.occurredAt ?? null, now),
    );
  }

  requestTakeoff(airportId: string, actorId: string, { details, parking }: RequestTakeoffInput): Promise<Departure> {
    return this.recordChange(airportId, async (tx) => {
      await lockAirport(tx, airportId);
      const { stand, arrivalId, parkedAt } = await this.parking(tx, airportId, details.aircraftId, parking);
      const { aircraftId, operatorId, flightNumber, route } = details;
      const aircraft = await tx.aircraft.findFirst({
        where: { airportId, id: aircraftId, operatorId, retiredAt: null, operator: { retiredAt: null } },
        select: { id: true },
      });
      if (!aircraft) throw new BadRequestException("Choose active aircraft registered to the Operator at this Airport");
      const movement = await tx.movement.create({
        data: {
          airportId, aircraftId, operatorId, flightNumber, route, arrivalId, direction: "departure",
          priority: details.priority ?? false,
          emergency: details.emergency ?? false,
          passengers: details.traffic === "passenger" ? details.passengers : null,
          cargoKg: details.traffic === "cargo" ? details.cargoKg : null,
        },
        select: departureDetails,
      });
      const occurredAt = this.clock.now();
      const entry = await tx.movementEntry.create({
        data: {
          airportId, movementId: movement.id, actorId, occurredAt,
          sequence: 1, state: "takeoff_requested", standId: stand.id,
        },
        select: entryDetails,
      });
      return toDeparture(movement, [entry], parkedAt, occurredAt);
    });
  }

  waitAtStand(airportId: string, movementId: string, actorId: string, delayReason: WaitAtStandInput["delayReason"]): Promise<Departure> {
    return this.advance(airportId, movementId, actorId, ["takeoff_requested", "waiting_at_stand"],
      async (tx, timezone, occurredAt) => {
        const runways = await runwayOptions(tx, airportId, occurredAt, timezone);
        if (runways.some((runway) => runway.unavailableReason === null)) {
          throw new ConflictException("Waiting at stand requires all runways to be unavailable");
        }
        return { state: "waiting_at_stand", delayReason };
      });
  }

  clearForTakeoff(airportId: string, movementId: string, actorId: string, runwayId: string): Promise<Departure> {
    return this.advance(airportId, movementId, actorId, ["takeoff_requested", "waiting_at_stand"],
      async (tx, timezone) => {
        const occurredAt = await requireAvailableRunway(tx, airportId, this.clock, timezone, runwayId);
        return { state: "cleared_for_takeoff", runwayId, occurredAt };
      });
  }

  recordDeparture(airportId: string, movementId: string, actorId: string): Promise<Departure> {
    return this.advance(airportId, movementId, actorId, ["cleared_for_takeoff"],
      async (tx, _timezone, occurredAt, previous) => {
        // The departure is billed: exactly one draft Invoice per Movement (#15).
        const invoice = await recordPendingInvoice(tx, airportId, movementId, occurredAt);
        await this.invoiceJobs.enqueue(tx, { airportId, invoiceId: invoice.id });
        return { state: "departed", runwayId: previous.runway?.id };
      });
  }

  private advance(
    airportId: string, movementId: string, actorId: string, required: DepartureState[],
    next: (tx: TenantTransaction, timezone: string, occurredAt: Date, previous: EntryDetails) => Promise<{
      state: DepartureState; runwayId?: string; delayReason?: WaitAtStandInput["delayReason"]; occurredAt?: Date;
    }>,
  ): Promise<Departure> {
    return this.recordChange(airportId, async (tx) => {
      const { timezone } = await lockAirport(tx, airportId);
      const row = await tx.movement.findFirst({
        where: { id: movementId, airportId, direction: "departure" },
        select: departureWithHistory,
      });
      if (!row) throw new NotFoundException("Departure Movement not found at this Airport");
      const { entries, arrival, ...movement } = row;
      const previous = entries.at(-1);
      if (!previous || !isDepartureState(previous.state)) throw new Error("Invalid Departure Movement state");
      if (!required.includes(previous.state)) {
        throw new ConflictException(`Departure must be ${required.map((state) => DEPARTURE_STATE_LABELS[state]).join(" or ")} (currently ${DEPARTURE_STATE_LABELS[previous.state]})`);
      }
      const occurredAt = this.clock.now();
      const step = await next(tx, timezone, occurredAt, previous);
      const entry = await tx.movementEntry.create({
        data: {
          airportId, movementId, actorId, occurredAt, ...step,
          sequence: previous.sequence + 1, standId: previous.stand?.id,
        },
        select: entryDetails,
      });
      return toDeparture(movement, [...entries, entry], arrival?.entries[0]?.occurredAt ?? null, entry.occurredAt);
    });
  }

  private async recordChange(airportId: string, work: (tx: TenantTransaction) => Promise<Departure>): Promise<Departure> {
    const departure = await this.database.run(airportId, work);
    this.liveBoard.movementChanged(airportId);
    return departure;
  }

  private async parking(
    tx: TenantTransaction, airportId: string, aircraftId: string, parking: RequestTakeoffInput["parking"],
  ) {
    if ("arrivalId" in parking) {
      const arrival = await tx.movement.findFirst({
        where: { id: parking.arrivalId, airportId, direction: "arrival" },
        select: {
          id: true,
          aircraftId: true,
          pairedDeparture: { select: { id: true } },
          entries: parkedEntries,
        },
      });
      if (!arrival) throw new NotFoundException("Arrival Movement not found at this Airport");
      const [parked] = arrival.entries;
      if (arrival.aircraftId !== aircraftId || !parked?.stand || arrival.pairedDeparture) {
        throw new ConflictException("Choose an unpaired Arrival for this aircraft on a stand");
      }
      return { stand: parked.stand, arrivalId: arrival.id, parkedAt: parked.occurredAt };
    }

    const stand = await tx.stand.findFirst({
      where: { airportId, id: parking.standId, retiredAt: null },
      select: { id: true, designator: true },
    });
    if (!stand) throw new NotFoundException("Active stand not found at this Airport");
    const occupied = await occupiedStands(tx, airportId, { OR: [{ standId: stand.id }, { movement: { aircraftId } }] });
    if (occupied.length) throw new ConflictException("Choose a free stand or pair with the aircraft's parked Arrival");
    return { stand, arrivalId: null, parkedAt: null };
  }
}
