import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import type { CreateRunwayInput, Runway, RunwayStatus, RunwayStatusChange } from "@runwayledger/contracts";
import { recordAuditEntry } from "../audit/audit-log";
import { Prisma } from "../generated/prisma/client";
import { TenantDatabase, type TenantTransaction } from "../tenancy";
import { ConfigurationClock } from "./configuration-clock";

const latestStatus = { orderBy: { revision: "desc" }, take: 1 } satisfies Prisma.RunwayStatusChangeFindManyArgs;

type RunwayRow = { id: string; designator: string; retiredAt: Date | null };
type StatusRow = { status: RunwayStatus; changedAt: Date };

function toStatusChange(row: StatusRow): RunwayStatusChange {
  return { status: row.status, changedAt: row.changedAt.toISOString() };
}

function toRunway(row: RunwayRow, change: StatusRow | undefined): Runway {
  if (!change) throw new Error("Runway is missing its initial status");
  return {
    id: row.id,
    designator: row.designator,
    retiredAt: row.retiredAt?.toISOString() ?? null,
    status: change.status,
    statusChangedAt: change.changedAt.toISOString(),
  };
}

@Injectable()
export class RunwaysService {
  constructor(
    private readonly airportDatabase: TenantDatabase,
    private readonly clock: ConfigurationClock,
  ) {}

  list(airportId: string, includeRetired = false): Promise<Runway[]> {
    return this.airportDatabase.run(airportId, async (tx) => {
      const rows = await tx.runway.findMany({
        where: includeRetired ? { airportId } : { airportId, retiredAt: null },
        include: { statusChanges: latestStatus },
        orderBy: { designator: "asc" },
      });
      return rows.map((row) => toRunway(row, row.statusChanges[0]));
    });
  }

  async create(airportId: string, actorId: string, input: CreateRunwayInput): Promise<Runway> {
    try {
      return await this.airportDatabase.run(airportId, async (tx) => {
        const occurredAt = this.clock.now();
        const row = await tx.runway.create({ data: { airportId, designator: input.designator } });
        const initialStatus = await tx.runwayStatusChange.create({
          data: { airportId, runwayId: row.id, status: input.status, revision: 1, changedAt: occurredAt },
        });
        const runway = toRunway(row, initialStatus);
        await recordAuditEntry(tx, {
          airportId, actorId, occurredAt, action: "create", resourceType: "runway",
          resourceId: runway.id, before: null, after: runway,
        });
        return runway;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("A runway with this designator already exists at the Airport");
      }
      throw error;
    }
  }

  changeStatus(airportId: string, runwayId: string, actorId: string, status: RunwayStatus): Promise<Runway> {
    return this.airportDatabase.run(airportId, async (tx) => {
      const row = await this.lockRunway(tx, airportId, runwayId);
      if (row.retiredAt) throw new ConflictException("A retired runway's status cannot be changed");

      const previous = await this.latestChange(tx, airportId, runwayId);
      const before = toRunway(row, previous);
      if (previous.status === status) return before;

      const occurredAt = new Date(Math.max(this.clock.now().getTime(), previous.changedAt.getTime()));
      const change = await tx.runwayStatusChange.create({
        data: { airportId, runwayId, status, revision: previous.revision + 1, changedAt: occurredAt },
      });
      const after = toRunway(row, change);
      await recordAuditEntry(tx, {
        airportId, actorId, occurredAt, action: "change", resourceType: "runway", resourceId: runwayId, before, after,
      });
      return after;
    });
  }

  retire(airportId: string, runwayId: string, actorId: string): Promise<Runway> {
    return this.airportDatabase.run(airportId, async (tx) => {
      const row = await this.lockRunway(tx, airportId, runwayId);
      const previous = await this.latestChange(tx, airportId, runwayId);
      const before = toRunway(row, previous);
      if (row.retiredAt) return before;

      const occurredAt = new Date(Math.max(this.clock.now().getTime(), previous.changedAt.getTime()));
      const retired = await tx.runway.update({
        where: { airportId_id: { airportId, id: runwayId } },
        data: { retiredAt: occurredAt },
      });
      const after = toRunway(retired, previous);
      await recordAuditEntry(tx, {
        airportId, actorId, occurredAt, action: "retire", resourceType: "runway", resourceId: runwayId, before, after,
      });
      return after;
    });
  }

  statusAt(airportId: string, runwayId: string, at: Date): Promise<RunwayStatusChange> {
    return this.airportDatabase.run(airportId, async (tx) => {
      const row = await tx.runway.findFirst({
        where: { id: runwayId, airportId, OR: [{ retiredAt: null }, { retiredAt: { gt: at } }] },
        select: { statusChanges: { ...latestStatus, where: { changedAt: { lte: at } } } },
      });
      const change = row?.statusChanges[0];
      if (!change) throw new NotFoundException("Runway was not active at that time");
      return toStatusChange(change);
    });
  }

  history(airportId: string, runwayId: string): Promise<RunwayStatusChange[]> {
    return this.airportDatabase.run(airportId, async (tx) => {
      const row = await tx.runway.findFirst({
        where: { id: runwayId, airportId },
        select: { statusChanges: { orderBy: { revision: "asc" } } },
      });
      if (!row) throw new NotFoundException("Runway not found");
      return row.statusChanges.map(toStatusChange);
    });
  }

  // Lock the runway so concurrent changes use the last committed status as their before value.
  private async lockRunway(tx: TenantTransaction, airportId: string, runwayId: string): Promise<RunwayRow> {
    const [row] = await tx.$queryRaw<RunwayRow[]>`
      SELECT id, designator, retired_at AS "retiredAt" FROM runways
      WHERE airport_id = ${airportId} AND id = ${runwayId}
      FOR UPDATE
    `;
    if (!row) throw new NotFoundException("Runway not found");
    return row;
  }

  private latestChange(tx: TenantTransaction, airportId: string, runwayId: string) {
    return tx.runwayStatusChange.findFirstOrThrow({
      where: { airportId, runwayId },
      orderBy: latestStatus.orderBy,
    });
  }
}
