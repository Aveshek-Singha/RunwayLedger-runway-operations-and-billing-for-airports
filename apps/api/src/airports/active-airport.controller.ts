import { Controller, Get, NotFoundException, Param } from "@nestjs/common";
import type { Airport, AirportMember, AirportRole } from "@runwayledger/contracts";
import { type ActiveAirport, AirportScoped, CurrentAirport, TenantDatabase } from "../tenancy";
import { airportFields, toAirport } from "./airports.service";

/** An Airport's own view of itself. Every query runs under the active Airport's RLS. */
@AirportScoped()
@Controller("airports/:airportId")
export class ActiveAirportController {
  constructor(private readonly tenant: TenantDatabase) {}

  @Get()
  async get(@CurrentAirport() active: ActiveAirport, @Param("airportId") airportId: string): Promise<Airport> {
    return this.tenant.run(active.id, async (tx) => {
      const row = await tx.organization.findUnique({ where: { id: airportId }, select: airportFields });
      if (!row) throw new NotFoundException("Airport not found");
      return toAirport(row);
    });
  }

  @Get("members")
  async members(@CurrentAirport() active: ActiveAirport, @Param("airportId") airportId: string): Promise<AirportMember[]> {
    return this.tenant.run(active.id, async (tx) => {
      const airport = await tx.organization.findUnique({ where: { id: airportId }, select: { id: true } });
      if (!airport) throw new NotFoundException("Airport not found");
      const members = await tx.member.findMany({
        where: { organizationId: airportId },
        select: { role: true, user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: "asc" },
      });
      return members.map((m) => ({
        userId: m.user.id,
        name: m.user.name,
        email: m.user.email,
        role: m.role as AirportRole,
      }));
    });
  }
}
