import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { type Arrival, type ArrivalOptions, ARRIVAL_STATE_LABELS, type ArrivalState, type RequestLandingInput } from "@runwayledger/contracts";
import type { Prisma } from "../generated/prisma/client";
import { ConfigurationClock } from "../runway-configuration/configuration-clock";
import { TenantDatabase, type TenantTransaction } from "../tenancy";

import { runwayOptions } from "./runway-availability";

const movementDetails = {
  id: true, flightNumber: true, route: true, passengers: true, cargoKg: true,
  aircraft: { select: { id: true, registration: true } },
  operator: { select: { id: true, name: true } },
} satisfies Prisma.MovementSelect;
const locationDetails = { select: { id: true, designator: true } };
const entryDetails = {
  sequence: true, state: true, actorId: true, occurredAt: true, runway: locationDetails, stand: locationDetails,
} satisfies Prisma.MovementEntrySelect;

const latestEntry = { select: entryDetails, orderBy: { sequence: "desc" }, take: 1 } satisfies Prisma.MovementEntryFindManyArgs;

type MovementDetails = Prisma.MovementGetPayload<{ select: typeof movementDetails }>;
type EntryDetails = Prisma.MovementEntryGetPayload<{ select: typeof entryDetails }>;

function toArrival(movement: MovementDetails, entry: EntryDetails): Arrival {
  return { ...movement, latestEntry: { ...entry, occurredAt: entry.occurredAt.toISOString() } };
}

@Injectable()
export class ArrivalsService {
  constructor(private readonly database: TenantDatabase, private readonly clock: ConfigurationClock) {}

  list(airportId: string): Promise<Arrival[]> {
    return this.database.run(airportId, async (tx) => {
      const rows = await tx.movement.findMany({
        where: { airportId, direction: "arrival", entries: { none: { state: "on_stand" } } },
        select: { ...movementDetails, entries: latestEntry },
        orderBy: { id: "asc" },
      });
      return rows.flatMap(({ entries: [entry], ...movement }) => entry ? [toArrival(movement, entry)] : []);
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
      const stands = await tx.stand.findMany({
        where: { airportId, retiredAt: null }, ...locationDetails, orderBy: { designator: "asc" },
      });
      const runways = await runwayOptions(tx, airportId, this.clock.now(), airport.timezone);
      return { timezone: airport.timezone, aircraft, stands, runways };
    });
  }

  requestLanding(airportId: string, actorId: string, input: RequestLandingInput): Promise<Arrival> {
    return this.database.run(airportId, async (tx) => {
      await this.lockAirport(tx, airportId);
      const { aircraftId, operatorId, route, flightNumber } = input;
      const aircraft = await tx.aircraft.findFirst({
        where: { id: aircraftId, airportId, operatorId, retiredAt: null, operator: { retiredAt: null } },
        select: { id: true },
      });
      if (!aircraft) throw new BadRequestException("Choose active aircraft registered to the Operator at this Airport");

      const movement = await tx.movement.create({
        data: {
          airportId, aircraftId, operatorId, route, flightNumber, direction: "arrival",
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
      return toArrival(movement, entry);
    });
  }

  clearToLand(airportId: string, movementId: string, actorId: string, runwayId: string): Promise<Arrival> {
    return this.database.run(airportId, async (tx) => {
      const { timezone } = await this.lockAirport(tx, airportId);
      const { movement, previous } = await this.loadForTransition(tx, airportId, movementId, "landing_requested");
      // Runway configuration takes this lock when changing status or retiring the runway.
      const [locked] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM runways WHERE airport_id = ${airportId} AND id = ${runwayId} FOR NO KEY UPDATE
      `;
      if (!locked) throw new NotFoundException("Active runway not found at this Airport");
      const occurredAt = this.clock.now();
      const [runway] = await runwayOptions(tx, airportId, occurredAt, timezone, runwayId);
      if (!runway) throw new NotFoundException("Active runway not found at this Airport");
      if (runway.unavailableReason) {
        throw new ConflictException(`Runway ${runway.designator} is unavailable (${runway.unavailableReason})`);
      }
      const entry = await this.appendEntry(tx, {
        airportId, movementId, actorId, state: "cleared_to_land", sequence: previous.sequence + 1, occurredAt, runwayId,
      });
      return toArrival(movement, entry);
    });
  }

  recordLanding(airportId: string, movementId: string, actorId: string): Promise<Arrival> {
    return this.database.run(airportId, async (tx) => {
      await this.lockAirport(tx, airportId);
      const { movement, previous } = await this.loadForTransition(tx, airportId, movementId, "cleared_to_land");
      const entry = await this.appendEntry(tx, {
        airportId, movementId, actorId, state: "landed", sequence: previous.sequence + 1,
        occurredAt: this.clock.now(), runwayId: previous.runway?.id,
      });
      return toArrival(movement, entry);
    });
  }

  assignStand(airportId: string, movementId: string, actorId: string, standId: string): Promise<Arrival> {
    return this.database.run(airportId, async (tx) => {
      await this.lockAirport(tx, airportId);
      const { movement, previous } = await this.loadForTransition(tx, airportId, movementId, "landed");
      const stand = await tx.stand.findFirst({ where: { id: standId, airportId, retiredAt: null }, select: { id: true } });
      if (!stand) throw new NotFoundException("Active stand not found at this Airport");

      const entry = await this.appendEntry(tx, {
        airportId, movementId, actorId, state: "on_stand", sequence: previous.sequence + 1,
        occurredAt: this.clock.now(), runwayId: previous.runway?.id, standId,
      });
      return toArrival(movement, entry);
    });
  }

  private async loadForTransition(tx: TenantTransaction, airportId: string, id: string, required: ArrivalState) {
    const row = await tx.movement.findFirst({
      where: { id, airportId, direction: "arrival" },
      select: { ...movementDetails, entries: latestEntry },
    });
    if (!row) throw new NotFoundException("Arrival Movement not found");
    const { entries: [previous], ...movement } = row;
    if (!previous) throw new NotFoundException("Arrival Movement has no recorded state");
    if (previous.state !== required) {
      throw new ConflictException(
        `Arrival must be ${ARRIVAL_STATE_LABELS[required]} (currently ${ARRIVAL_STATE_LABELS[previous.state]})`,
      );
    }
    return { movement, previous };
  }

  private appendEntry(tx: TenantTransaction, data: Prisma.MovementEntryUncheckedCreateInput) {
    return tx.movementEntry.create({ data, select: entryDetails });
  }

  private async lockAirport(tx: TenantTransaction, airportId: string) {
    // Registry and operating-hours changes also lock the Airport.
    const [airport] = await tx.$queryRaw<{ timezone: string }[]>`
      SELECT timezone FROM airports WHERE id = ${airportId} FOR NO KEY UPDATE
    `;
    if (!airport) throw new NotFoundException("Airport not found");
    return airport;
  }
}
