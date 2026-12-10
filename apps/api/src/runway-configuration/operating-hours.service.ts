import { Injectable, NotFoundException } from "@nestjs/common";
import { type OperatingHours, type OperatingWindow, setOperatingHoursSchema } from "@runwayledger/contracts";
import { recordAuditEntry } from "../audit/audit-log";
import type { AirportOperatingHours } from "../generated/prisma/client";
import { TenantDatabase, type TenantTransaction } from "../tenancy";
import { ConfigurationClock } from "./configuration-clock";

function toOperatingHours(timezone: string, row: AirportOperatingHours | null): OperatingHours {
  const windows = row && !row.retiredAt ? setOperatingHoursSchema.parse({ windows: row.windows }).windows : null;
  return { timezone, windows };
}

@Injectable()
export class OperatingHoursService {
  constructor(
    private readonly airportDatabase: TenantDatabase,
    private readonly clock: ConfigurationClock,
  ) {}

  get(airportId: string): Promise<OperatingHours> {
    return this.airportDatabase.run(airportId, async (tx) => {
      const { timezone, operatingHours } = await tx.organization.findUniqueOrThrow({
        where: { id: airportId },
        select: { timezone: true, operatingHours: true },
      });
      return toOperatingHours(timezone, operatingHours);
    });
  }

  set(airportId: string, actorId: string, windows: OperatingWindow[]): Promise<OperatingHours> {
    return this.airportDatabase.run(airportId, async (tx) => {
      const { timezone, current } = await this.loadForUpdate(tx, airportId);
      const before = current ? toOperatingHours(timezone, current) : null;
      if (JSON.stringify(before?.windows) === JSON.stringify(windows)) return { timezone, windows };

      await tx.airportOperatingHours.upsert({
        where: { airportId },
        create: { airportId, windows },
        update: { windows, retiredAt: null },
      });
      const after = { timezone, windows };
      await recordAuditEntry(tx, {
        airportId,
        actorId,
        occurredAt: this.clock.now(),
        action: current ? "change" : "create",
        resourceType: "operating_hours",
        resourceId: airportId,
        before,
        after,
      });
      return after;
    });
  }

  retire(airportId: string, actorId: string): Promise<OperatingHours> {
    return this.airportDatabase.run(airportId, async (tx) => {
      const { timezone, current } = await this.loadForUpdate(tx, airportId);
      const before = toOperatingHours(timezone, current);
      if (before.windows === null) return before;

      const occurredAt = this.clock.now();
      await tx.airportOperatingHours.update({ where: { airportId }, data: { retiredAt: occurredAt } });
      const after = { timezone, windows: null };
      await recordAuditEntry(tx, {
        airportId,
        actorId,
        occurredAt,
        action: "retire",
        resourceType: "operating_hours",
        resourceId: airportId,
        before,
        after,
      });
      return after;
    });
  }

  // The Airport row also serializes two requests setting hours for the first time.
  private async loadForUpdate(tx: TenantTransaction, airportId: string) {
    const [airport] = await tx.$queryRaw<{ timezone: string }[]>`
      SELECT timezone FROM airports WHERE id = ${airportId} FOR UPDATE
    `;
    if (!airport) throw new NotFoundException("Airport not found");
    const current = await tx.airportOperatingHours.findUnique({ where: { airportId } });
    return { timezone: airport.timezone, current };
  }
}
