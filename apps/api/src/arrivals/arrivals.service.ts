import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import {
  type Arrival, type ArrivalOptions, ARRIVAL_STATE_LABELS, type ArrivalState, type HoldArrivalInput,
  type RequestLandingInput,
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



type MovementDetails = Prisma.MovementGetPayload<{ select: typeof movementDetails }>;
type EntryDetails = Prisma.MovementEntryGetPayload<{ select: typeof entryDetails }>;

function isArrivalState(state: string): state is ArrivalState {
  return Object.hasOwn(ARRIVAL_STATE_LABELS, state);
}

function toArrival(movement: MovementDetails, entry: EntryDetails, history: EntryDetails[], now: Date): Arrival {
  const latestState = [...history].reverse().find((step) => !step.correctionField) ?? entry;
  const firstHold = history.find((step) => step.state === "holding");
  const cleared = history.find((step) => step.state === "cleared_to_land");
  const elapsed = firstHold ? (cleared?.occurredAt ?? now).getTime() - firstHold.occurredAt.getTime() : 0;
  const state = latestState.state;
  if (!isArrivalState(state)) throw new Error("Invalid Arrival Movement state");
  return {
    ...movement,
    ...correctedMovementMeasures(movement, history),
    holdingMinutes: Math.max(elapsed, 0) / 60_000,
    requestedAt: (history[0]?.occurredAt ?? entry.occurredAt).toISOString(),
    latestEntry: {
      state, sequence: latestState.sequence, actorId: latestState.actorId, occurredAt: latestState.occurredAt.toISOString(),
      runway: latestState.runway, stand: latestState.stand, delayReason: latestState.delayReason,
    },
  };
}

@Injectable()
export class ArrivalsService {
  constructor(
    private readonly database: TenantDatabase,
    private readonly clock: ConfigurationClock,
    private readonly liveBoard: LiveBoardSocket,
    private readonly invoiceJobs: InvoiceJobs,
  ) {}

  list(airportId: string): Promise<Arrival[]> {
    return this.database.run(airportId, async (tx) => {
      const rows = await tx.movement.findMany({
        where: { airportId, direction: "arrival", entries: { none: { state: "on_stand" } } },
        select: { ...movementDetails, entries: movementHistory },
        orderBy: { id: "asc" },
      });
      const now = this.clock.now();
      return rows.flatMap(({ entries, ...movement }) => {
        const entry = entries.at(-1);
        return entry ? [toArrival(movement, entry, entries, now)] : [];
      });
    });
  }

  options(airportId: string): Promise<ArrivalOptions> {
    return this.database.run(airportId, async (tx) => {
      const airport = await tx.organization.findUnique({ where: { id: airportId }, select: { timezone: true } });
      if (!airport) throw new NotFoundException("Airport not found");
      const aircraft = await tx.aircraft.findMany({
        where: { airportId, retiredAt: null, operator: { retiredAt: null } },
        select: { id: true, registration: true, operator: movementDetails.operator },
        orderBy: { registration: "asc" },
      });
      const occupied = (await occupiedStands(tx, airportId)).flatMap(({ standId }) => standId ? [standId] : []);
      const stands = await tx.stand.findMany({
        where: { airportId, retiredAt: null, id: { notIn: occupied } }, ...locationDetails, orderBy: { designator: "asc" },
      });
      const runways = await runwayOptions(tx, airportId, this.clock.now(), airport.timezone);
      return { timezone: airport.timezone, aircraft, stands, runways };
    });
  }

  requestLanding(airportId: string, actorId: string, input: RequestLandingInput): Promise<Arrival> {
    return this.recordChange(airportId, async (tx) => {
      await lockAirport(tx, airportId);
      const { aircraftId, operatorId, route, flightNumber } = input;
      const aircraft = await tx.aircraft.findFirst({
        where: { id: aircraftId, airportId, operatorId, retiredAt: null, operator: { retiredAt: null } },
        select: { id: true },
      });
      if (!aircraft) throw new BadRequestException("Choose active aircraft registered to the Operator at this Airport");

      const movement = await tx.movement.create({
        data: {
          airportId, aircraftId, operatorId, route, flightNumber, direction: "arrival",
          priority: input.priority ?? false,
          emergency: input.emergency ?? false,
          passengers: input.traffic === "passenger" ? input.passengers : null,
          cargoKg: input.traffic === "cargo" ? input.cargoKg : null,
        },
        select: movementDetails,
      });
      const entry = await tx.movementEntry.create({
        data: {
          airportId, movementId: movement.id, actorId, state: "landing_requested", sequence: 1, occurredAt: this.clock.now(),
        },
        select: entryDetails,
      });
      return toArrival(movement, entry, [entry], entry.occurredAt);
    });
  }

  hold(airportId: string, movementId: string, actorId: string, delayReason: HoldArrivalInput["delayReason"]): Promise<Arrival> {
    return this.recordChange(airportId, async (tx) => {
      const { timezone } = await lockAirport(tx, airportId);
      const { movement, previous, entries } = await this.loadForTransition(tx, airportId, movementId, "landing_requested", "holding");
      const occurredAt = this.clock.now();
      const runways = await runwayOptions(tx, airportId, occurredAt, timezone);
      if (runways.some((runway) => runway.unavailableReason === null)) {
        throw new ConflictException("Holding requires all runways to be unavailable");
      }
      const entry = await this.appendEntry(tx, {
        airportId, movementId, actorId, state: "holding", sequence: previous.sequence + 1, occurredAt, delayReason,
      });
      return toArrival(movement, entry, [...entries, entry], entry.occurredAt);
    });
  }

  clearToLand(airportId: string, movementId: string, actorId: string, runwayId: string): Promise<Arrival> {
    return this.recordChange(airportId, async (tx) => {
      const { timezone } = await lockAirport(tx, airportId);
      const { movement, previous, entries } = await this.loadForTransition(tx, airportId, movementId, "landing_requested", "holding");
      const occurredAt = await requireAvailableRunway(tx, airportId, this.clock, timezone, runwayId);
      const entry = await this.appendEntry(tx, {
        airportId, movementId, actorId, state: "cleared_to_land", sequence: previous.sequence + 1, occurredAt, runwayId,
      });
      return toArrival(movement, entry, [...entries, entry], entry.occurredAt);
    });
  }

  recordLanding(airportId: string, movementId: string, actorId: string): Promise<Arrival> {
    return this.recordChange(airportId, async (tx) => {
      await lockAirport(tx, airportId);
      const { movement, previous, entries } = await this.loadForTransition(tx, airportId, movementId, "cleared_to_land");
      const entry = await this.appendEntry(tx, {
        airportId, movementId, actorId, state: "landed", sequence: previous.sequence + 1,
        occurredAt: this.clock.now(), runwayId: previous.runway?.id,
      });
      const invoice = await recordPendingInvoice(tx, airportId, movementId, entry.occurredAt);
      await this.invoiceJobs.enqueue(tx, { airportId, invoiceId: invoice.id });
      return toArrival(movement, entry, [...entries, entry], entry.occurredAt);
    });
  }

  assignStand(airportId: string, movementId: string, actorId: string, standId: string): Promise<Arrival> {
    return this.recordChange(airportId, async (tx) => {
      await lockAirport(tx, airportId);
      const { movement, previous, entries } = await this.loadForTransition(tx, airportId, movementId, "landed");
      const stand = await tx.stand.findFirst({ where: { id: standId, airportId, retiredAt: null }, select: { id: true } });
      if (!stand) throw new NotFoundException("Active stand not found at this Airport");
      const occupied = await occupiedStands(tx, airportId, { standId });
      if (occupied.length) throw new ConflictException("Stand is occupied by a Movement");

      const entry = await this.appendEntry(tx, {
        airportId, movementId, actorId, state: "on_stand", sequence: previous.sequence + 1,
        occurredAt: this.clock.now(), runwayId: previous.runway?.id, standId,
      });
      return toArrival(movement, entry, [...entries, entry], entry.occurredAt);
    });
  }

  private async recordChange(airportId: string, record: (tx: TenantTransaction) => Promise<Arrival>): Promise<Arrival> {
    const arrival = await this.database.run(airportId, record);
    this.liveBoard.movementChanged(airportId);
    return arrival;
  }

  private async loadForTransition(tx: TenantTransaction, airportId: string, id: string, ...required: ArrivalState[]) {
    const row = await tx.movement.findFirst({
      where: { id, airportId, direction: "arrival" },
      select: { ...movementDetails, entries: movementHistory },
    });
    if (!row) throw new NotFoundException("Arrival Movement not found");
    const { entries, ...movement } = row;
    const previous = entries.at(-1);
    if (!previous) throw new NotFoundException("Arrival Movement has no recorded state");
    if (!isArrivalState(previous.state)) throw new Error("Invalid Arrival Movement state");
    if (!required.includes(previous.state)) {
      throw new ConflictException(
        `Arrival must be ${required.map((state) => ARRIVAL_STATE_LABELS[state]).join(" or ")} (currently ${ARRIVAL_STATE_LABELS[previous.state]})`,
      );
    }
    return { movement, previous, entries };
  }

  private appendEntry(tx: TenantTransaction, data: Prisma.MovementEntryUncheckedCreateInput) {
    return tx.movementEntry.create({ data, select: entryDetails });
  }
}
