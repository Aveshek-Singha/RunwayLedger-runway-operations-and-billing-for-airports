import { Body, Controller, Get, HttpCode, Post, Put } from "@nestjs/common";
import {
  AIRPORT_ADMIN_ROLE,
  type OperatingHours,
  type SetOperatingHoursInput,
  setOperatingHoursSchema,
} from "@runwayledger/contracts";
import { RequireAirportRoles } from "../airports/airport-role.guard";
import { AuditActorId } from "../audit/audit-log";
import { ZodBody } from "../common/zod-body.pipe";
import { type ActiveAirport, AirportScoped, CurrentAirport } from "../tenancy";
import { OperatingHoursService } from "./operating-hours.service";

@AirportScoped()
@Controller("airports/:airportId/operating-hours")
export class OperatingHoursController {
  constructor(private readonly hours: OperatingHoursService) {}

  @Get()
  get(@CurrentAirport() airport: ActiveAirport): Promise<OperatingHours> {
    return this.hours.get(airport.id);
  }

  @RequireAirportRoles(AIRPORT_ADMIN_ROLE)
  @Put()
  set(
    @CurrentAirport() airport: ActiveAirport,
    @AuditActorId() actorId: string,
    @Body(new ZodBody(setOperatingHoursSchema)) input: SetOperatingHoursInput,
  ): Promise<OperatingHours> {
    return this.hours.set(airport.id, actorId, input.windows);
  }

  @RequireAirportRoles(AIRPORT_ADMIN_ROLE)
  @Post("retire")
  @HttpCode(200)
  retire(@CurrentAirport() airport: ActiveAirport, @AuditActorId() actorId: string): Promise<OperatingHours> {
    return this.hours.retire(airport.id, actorId);
  }
}
