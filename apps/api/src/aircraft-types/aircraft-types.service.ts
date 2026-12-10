import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import type { AircraftType, AuditEntry, ChangeAircraftTypeInput, CreateAircraftTypeInput } from "@runwayledger/contracts";
import { listAuditEntries, recordAuditEntry } from "../audit/audit-log";
import { Prisma } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";

const resourceType = "aircraft_type";

@Injectable()
export class AircraftTypesService {
  constructor(private readonly prisma: PrismaService) {}

  list(): Promise<AircraftType[]> {
    return this.prisma.aircraftType.findMany({ orderBy: { icaoCode: "asc" } });
  }

  async get(id: string): Promise<AircraftType> {
    const aircraftType = await this.prisma.aircraftType.findUnique({ where: { id } });
    if (!aircraftType) throw new NotFoundException("Aircraft type not found");
    return aircraftType;
  }

  create(actorId: string, input: CreateAircraftTypeInput): Promise<AircraftType> {
    return this.write(async (tx) => {
      const after = await tx.aircraftType.create({ data: input });
      await recordAuditEntry(tx, {
        airportId: null,
        actorId,
        action: "create",
        resourceType,
        resourceId: after.id,
        before: null,
        after,
        occurredAt: new Date(),
      });
      return after;
    });
  }

  change(id: string, actorId: string, input: ChangeAircraftTypeInput): Promise<AircraftType> {
    return this.write(async (tx) => {
      // Serialize corrections so each audit entry starts from the last committed values.
      const [before] = await tx.$queryRaw<AircraftType[]>`
        SELECT id, icao_code AS "icaoCode", category, mtow_kg AS "mtowKg", seats
        FROM aircraft_types WHERE id = ${id} FOR UPDATE
      `;
      if (!before) throw new NotFoundException("Aircraft type not found");
      const next = { ...before, ...input };
      if (
        next.icaoCode === before.icaoCode &&
        next.category === before.category &&
        next.mtowKg === before.mtowKg &&
        next.seats === before.seats
      ) {
        return before;
      }

      const after = await tx.aircraftType.update({ where: { id }, data: input });
      await recordAuditEntry(tx, {
        airportId: null,
        actorId,
        action: "change",
        resourceType,
        resourceId: id,
        before,
        after,
        occurredAt: new Date(),
      });
      return after;
    });
  }

  auditLog(): Promise<AuditEntry[]> {
    return listAuditEntries(this.prisma, { airportId: null, resourceType });
  }

  private async write(operation: (tx: Prisma.TransactionClient) => Promise<AircraftType>): Promise<AircraftType> {
    try {
      return await this.prisma.$transaction(operation);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("An Aircraft type with this ICAO code already exists");
      }
      throw error;
    }
  }
}
