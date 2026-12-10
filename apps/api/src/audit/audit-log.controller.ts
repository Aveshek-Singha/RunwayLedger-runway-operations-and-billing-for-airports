import { Controller, Get } from "@nestjs/common";
import { AIRPORT_ADMIN_ROLE, type AuditEntry } from "@runwayledger/contracts";
import { RequireAirportRoles } from "../airports/airport-role.guard";
import { type ActiveAirport, AirportScoped, CurrentAirport, TenantDatabase } from "../tenancy";

@AirportScoped()
@Controller("airports/:airportId/audit-log")
export class AuditLogController {
  constructor(private readonly airportDatabase: TenantDatabase) {}

  @RequireAirportRoles(AIRPORT_ADMIN_ROLE)
  @Get()
  list(@CurrentAirport() airport: ActiveAirport): Promise<AuditEntry[]> {
    return this.airportDatabase.run(airport.id, async (tx) => {
      const entries = await tx.auditEntry.findMany({
        where: { airportId: airport.id },
        omit: { airportId: true },
        orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      });
      return entries.map((entry) => ({ ...entry, occurredAt: entry.occurredAt.toISOString() }));
    });
  }
}
