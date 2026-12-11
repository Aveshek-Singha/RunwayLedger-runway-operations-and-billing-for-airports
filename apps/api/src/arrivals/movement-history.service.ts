import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import {
  type CorrectMovementInput, type MovementCorrectionEvent, type MovementHistoryEvent, type MovementHistoryView,
  type MovementStateEvent, type MovementSummary,
} from "@runwayledger/contracts";
import type { Prisma } from "../generated/prisma/client";
import { ConfigurationClock } from "../runway-configuration/configuration-clock";
import { TenantDatabase, type TenantTransaction } from "../tenancy";
import { LiveBoardSocket } from "./live-board-socket";
import { correctedMovementMeasures, entryDetails, movementDetails, movementHistory } from "./movement-details";
import { lockAirport } from "./movement-locks";

const movementWithHistory = {
  ...movementDetails,
  direction: true,
  entries: movementHistory,
} satisfies Prisma.MovementSelect;

type MovementWithHistory = Prisma.MovementGetPayload<{ select: typeof movementWithHistory }>;
type HistoryEntry = MovementWithHistory["entries"][number];

function correctionNumber(value: Prisma.JsonValue | null): number {
  if (typeof value !== "number") throw new Error("Movement correction values must be numeric");
  return value;
}

function toMovementHistory(movement: MovementWithHistory, entries = movement.entries): MovementHistoryView {
  const current = correctedMovementMeasures(movement, entries);
  const events: MovementHistoryEvent[] = entries.map((entry): MovementHistoryEvent => {
    if (entry.correctionField) {
      if (!entry.correctionReason) throw new Error("Movement correction history is incomplete");
      const event: MovementCorrectionEvent = {
        type: "correction", field: entry.correctionField,
        oldValue: correctionNumber(entry.correctionOldValue), newValue: correctionNumber(entry.correctionNewValue),
        reason: entry.correctionReason, sequence: entry.sequence, actorId: entry.actorId, occurredAt: entry.occurredAt.toISOString(),
      };
      return event;
    }
    const event: MovementStateEvent = {
      type: "state", state: entry.state, sequence: entry.sequence, actorId: entry.actorId,
      occurredAt: entry.occurredAt.toISOString(), runway: entry.runway, stand: entry.stand, delayReason: entry.delayReason,
    };
    return event;
  });
  return {
    movementId: movement.id, direction: movement.direction, flightNumber: movement.flightNumber,
    ...current, events,
  };
}

@Injectable()
export class MovementHistoryService {
  constructor(
    private readonly database: TenantDatabase,
    private readonly clock: ConfigurationClock,
    private readonly liveBoard: LiveBoardSocket,
  ) {}

  list(airportId: string): Promise<MovementSummary[]> {
    return this.database.run(airportId, async (tx) => {
      const movements = await tx.movement.findMany({
        where: { airportId }, select: movementWithHistory, orderBy: [{ flightNumber: "asc" }, { id: "asc" }],
      });
      return movements.map((movement) => {
        const view = toMovementHistory(movement);
        const latestState = [...view.events].reverse().find((event) => event.type === "state");
        if (!latestState) throw new Error("Movement has no recorded state history");
        return {
          movementId: view.movementId, direction: view.direction, flightNumber: view.flightNumber,
          passengers: view.passengers, cargoKg: view.cargoKg,
          latestState: latestState.state, latestStateAt: latestState.occurredAt,
        };
      });
    });
  }

  history(airportId: string, movementId: string): Promise<MovementHistoryView> {
    return this.database.run(airportId, async (tx) => {
      const movement = await tx.movement.findFirst({ where: { id: movementId, airportId }, select: movementWithHistory });
      if (!movement) throw new NotFoundException("Movement not found at this Airport");
      return toMovementHistory(movement);
    });
  }

  correct(
    airportId: string, movementId: string, actorId: string, input: CorrectMovementInput,
  ): Promise<MovementHistoryView> {
    return this.recordChange(airportId, async (tx) => {
      await lockAirport(tx, airportId);
      const movement = await tx.movement.findFirst({ where: { id: movementId, airportId }, select: movementWithHistory });
      if (!movement) throw new NotFoundException("Movement not found at this Airport");
      const previous = movement.entries.at(-1);
      if (!previous) throw new NotFoundException("Movement has no recorded history");
      const current = correctedMovementMeasures(movement, movement.entries);
      const oldValue = current[input.field];
      if (oldValue === null) throw new BadRequestException(`Cannot correct ${input.field} for this Movement`);
      if (oldValue === input.newValue) throw new BadRequestException("Correction must change the current value");

      const entry = await tx.movementEntry.create({
        data: {
          airportId, movementId, actorId, state: previous.state, sequence: previous.sequence + 1,
          occurredAt: this.clock.now(), runwayId: previous.runway?.id ?? null, standId: previous.stand?.id ?? null,
          delayReason: previous.delayReason, correctionField: input.field,
          correctionOldValue: oldValue, correctionNewValue: input.newValue, correctionReason: input.reason,
        },
        select: entryDetails,
      });
      return toMovementHistory(movement, [...movement.entries, entry]);
    });
  }

  private async recordChange(
    airportId: string, change: (tx: TenantTransaction) => Promise<MovementHistoryView>,
  ): Promise<MovementHistoryView> {
    const history = await this.database.run(airportId, change);
    this.liveBoard.movementChanged(airportId);
    return history;
  }
}
