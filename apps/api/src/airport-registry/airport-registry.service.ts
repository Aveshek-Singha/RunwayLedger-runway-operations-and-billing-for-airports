import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import {
  type Aircraft, type AircraftInput, type ChangeAircraftInput, type ChangeOperatorInput,
  defaultBillingCurrency, type Operator, type OperatorInput, type Stand, type StandInput,
} from "@runwayledger/contracts";
import { recordAuditEntry } from "../audit/audit-log";
import { Prisma } from "../generated/prisma/client";
import { TenantDatabase, type TenantTransaction } from "../tenancy";

type Actor = { airportId: string; actorId: string };
type RegistryRow = { id: string; airportId: string; retiredAt: Date | null };
type Resource = "stand" | "operator" | "aircraft";
type Change<T> = { before: T | null; after: T };
const duplicateMessages: Record<Resource, string> = {
  stand: "A stand with this designator already exists at the Airport",
  operator: "An Operator with this code already exists at the Airport",
  aircraft: "Aircraft with this registration already exists at the Airport",
};

function snapshot<T extends RegistryRow>({ airportId: _airportId, retiredAt, ...row }: T) {
  return { ...row, retiredAt: retiredAt?.toISOString() ?? null };
}

@Injectable()
export class AirportRegistryService {
  constructor(private readonly database: TenantDatabase) {}

  listStands(airportId: string, includeRetired: boolean): Promise<Stand[]> {
    return this.database.run(airportId, async (tx) => {
      const stands = await tx.stand.findMany({
        where: includeRetired ? { airportId } : { airportId, retiredAt: null },
        orderBy: { designator: "asc" },
      });
      return stands.map(snapshot);
    });
  }

  createStand(actor: Actor, input: StandInput): Promise<Stand> {
    return this.write(actor, "stand", "create", async (tx) => {
      const after = snapshot(await tx.stand.create({ data: { airportId: actor.airportId, ...input } }));
      return { before: null, after };
    });
  }

  changeStand(actor: Actor, id: string, input: StandInput): Promise<Stand> {
    const where = { id, airportId: actor.airportId };
    return this.update(actor, "stand", "change",
      (tx) => tx.stand.findUnique({ where }),
      (tx) => tx.stand.update({ where, data: input }),
    );
  }

  retireStand(actor: Actor, id: string): Promise<Stand> {
    const where = { id, airportId: actor.airportId };
    return this.update(actor, "stand", "retire",
      (tx) => tx.stand.findUnique({ where }),
      (tx, _row, retiredAt) => tx.stand.update({ where, data: { retiredAt } }),
    );
  }

  listOperators(airportId: string, includeRetired: boolean): Promise<Operator[]> {
    return this.database.run(airportId, async (tx) => {
      const operators = await tx.operator.findMany({
        where: includeRetired ? { airportId } : { airportId, retiredAt: null },
        orderBy: [{ name: "asc" }, { icaoCode: "asc" }],
      });
      return operators.map(snapshot);
    });
  }

  createOperator(actor: Actor, input: OperatorInput): Promise<Operator> {
    return this.write(actor, "operator", "create", async (tx) => {
      const row = await tx.operator.create({
        data: { ...input, airportId: actor.airportId, billingCurrency: input.billingCurrency ?? defaultBillingCurrency[input.type] },
      });
      return { before: null, after: snapshot(row) };
    });
  }

  changeOperator(actor: Actor, id: string, input: ChangeOperatorInput): Promise<Operator> {
    const where = { id, airportId: actor.airportId };
    return this.update(actor, "operator", "change",
      (tx) => tx.operator.findUnique({ where }),
      (tx, row) => tx.operator.update({
        where,
        data: {
          ...input,
          billingCurrency: input.billingCurrency === null
            ? defaultBillingCurrency[input.type ?? row.type]
            : input.billingCurrency,
        },
      }),
    );
  }

  retireOperator(actor: Actor, id: string): Promise<Operator> {
    const where = { id, airportId: actor.airportId };
    return this.update(actor, "operator", "retire",
      (tx) => tx.operator.findUnique({ where }),
      async (tx, _row, retiredAt) => {
        const activeAircraft = await tx.aircraft.findFirst({
          where: { airportId: actor.airportId, operatorId: id, retiredAt: null },
          select: { id: true },
        });
        if (activeAircraft) throw new ConflictException("Reassign or retire the Operator's active aircraft first");
        return tx.operator.update({ where, data: { retiredAt } });
      },
    );
  }

  listAircraft(airportId: string, includeRetired: boolean): Promise<Aircraft[]> {
    return this.database.run(airportId, async (tx) => {
      const aircraft = await tx.aircraft.findMany({
        where: includeRetired ? { airportId } : { airportId, retiredAt: null },
        orderBy: { registration: "asc" },
      });
      return aircraft.map(snapshot);
    });
  }

  createAircraft(actor: Actor, input: AircraftInput): Promise<Aircraft> {
    return this.write(actor, "aircraft", "create", async (tx) => {
      await this.checkAircraftReferences(tx, actor.airportId, input);
      const after = snapshot(await tx.aircraft.create({ data: { ...input, airportId: actor.airportId } }));
      return { before: null, after };
    });
  }

  changeAircraft(actor: Actor, id: string, input: ChangeAircraftInput): Promise<Aircraft> {
    const where = { id, airportId: actor.airportId };
    return this.update(actor, "aircraft", "change",
      (tx) => tx.aircraft.findUnique({ where }),
      async (tx, row) => {
        await this.checkAircraftReferences(tx, actor.airportId, { ...row, ...input });
        return tx.aircraft.update({ where, data: input });
      },
    );
  }

  retireAircraft(actor: Actor, id: string): Promise<Aircraft> {
    const where = { id, airportId: actor.airportId };
    return this.update(actor, "aircraft", "retire",
      (tx) => tx.aircraft.findUnique({ where }),
      (tx, _row, retiredAt) => tx.aircraft.update({ where, data: { retiredAt } }),
    );
  }

  private async checkAircraftReferences(
    tx: TenantTransaction,
    airportId: string,
    input: Pick<AircraftInput, "aircraftTypeId" | "operatorId">,
  ): Promise<void> {
    const type = await tx.aircraftType.findUnique({ where: { id: input.aircraftTypeId }, select: { id: true } });
    if (!type) throw new NotFoundException("Aircraft type not found");
    const operator = await tx.operator.findUnique({
      where: { id: input.operatorId, airportId },
      select: { retiredAt: true },
    });
    if (!operator) throw new NotFoundException("Operator not found at the Airport");
    if (operator.retiredAt) throw new ConflictException("Choose an active Operator");
  }

  private update<T extends RegistryRow>(
    actor: Actor,
    resourceType: Resource,
    action: "change" | "retire",
    find: (tx: TenantTransaction) => Promise<T | null>,
    persist: (tx: TenantTransaction, row: T, occurredAt: Date) => Promise<T>,
  ) {
    return this.write(actor, resourceType, action, async (tx, occurredAt) => {
      const row = await find(tx);
      const label = resourceType === "operator" ? "Operator" : resourceType;
      if (!row) throw new NotFoundException(`No ${label} with that ID exists at the Airport`);
      const before = snapshot(row);
      if (row.retiredAt) {
        if (action === "retire") return { before, after: before };
        throw new ConflictException(`A retired ${label} cannot be changed`);
      }
      const after = snapshot(await persist(tx, row, occurredAt));
      return { before, after };
    });
  }

  private async write<T extends Prisma.InputJsonObject & { id: string }>(
    actor: Actor,
    resourceType: Resource,
    action: "create" | "change" | "retire",
    operation: (tx: TenantTransaction, occurredAt: Date) => Promise<Change<T>>,
  ): Promise<T> {
    try {
      return await this.database.run(actor.airportId, async (tx) => {
        // Serialize reference checks and audit snapshots across registry changes at this Airport.
        const [airport] = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM airports WHERE id = ${actor.airportId} FOR NO KEY UPDATE
        `;
        if (!airport) throw new NotFoundException("Airport not found");
        const occurredAt = new Date();
        const { before, after } = await operation(tx, occurredAt);
        if (JSON.stringify(before) !== JSON.stringify(after)) {
          await recordAuditEntry(tx, { ...actor, resourceType, action, resourceId: after.id, before, after, occurredAt });
        }
        return after;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException(duplicateMessages[resourceType]);
      }
      throw error;
    }
  }
}
