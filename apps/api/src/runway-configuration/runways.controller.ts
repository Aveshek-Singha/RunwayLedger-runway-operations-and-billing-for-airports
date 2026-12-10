import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import {
  AIRPORT_ADMIN_ROLE,
  type ChangeRunwayStatusInput,
  changeRunwayStatusSchema,
  type CreateRunwayInput,
  createRunwaySchema,
  includeRetiredRunwaysSchema,
  type Runway,
  type RunwayStatusChange,
  runwayStatusAtSchema,
} from "@runwayledger/contracts";
import { RequireAirportRoles } from "../airports/airport-role.guard";
import { AuditActorId } from "../audit/audit-log";
import { ZodBody } from "../common/zod-body.pipe";
import { type ActiveAirport, AirportScoped, CurrentAirport } from "../tenancy";
import { RunwaysService } from "./runways.service";

@AirportScoped()
@Controller("airports/:airportId/runways")
export class RunwaysController {
  constructor(private readonly runways: RunwaysService) {}

  @Get()
  list(
    @CurrentAirport() airport: ActiveAirport,
    @Query("includeRetired", new ZodBody(includeRetiredRunwaysSchema)) includeRetired: boolean,
  ): Promise<Runway[]> {
    return this.runways.list(airport.id, includeRetired);
  }

  @RequireAirportRoles(AIRPORT_ADMIN_ROLE)
  @Post()
  create(
    @CurrentAirport() airport: ActiveAirport,
    @AuditActorId() actorId: string,
    @Body(new ZodBody(createRunwaySchema)) input: CreateRunwayInput,
  ): Promise<Runway> {
    return this.runways.create(airport.id, actorId, input);
  }

  @RequireAirportRoles(AIRPORT_ADMIN_ROLE)
  @Patch(":runwayId/status")
  changeStatus(
    @CurrentAirport() airport: ActiveAirport,
    @AuditActorId() actorId: string,
    @Param("runwayId") runwayId: string,
    @Body(new ZodBody(changeRunwayStatusSchema)) input: ChangeRunwayStatusInput,
  ): Promise<Runway> {
    return this.runways.changeStatus(airport.id, runwayId, actorId, input.status);
  }

  @RequireAirportRoles(AIRPORT_ADMIN_ROLE)
  @Post(":runwayId/retire")
  @HttpCode(200)
  retire(
    @CurrentAirport() airport: ActiveAirport,
    @AuditActorId() actorId: string,
    @Param("runwayId") runwayId: string,
  ): Promise<Runway> {
    return this.runways.retire(airport.id, runwayId, actorId);
  }

  @Get(":runwayId/status")
  statusAt(
    @CurrentAirport() airport: ActiveAirport,
    @Param("runwayId") runwayId: string,
    @Query("at", new ZodBody(runwayStatusAtSchema)) at: Date,
  ): Promise<RunwayStatusChange> {
    return this.runways.statusAt(airport.id, runwayId, at);
  }

  @Get(":runwayId/history")
  history(
    @CurrentAirport() airport: ActiveAirport,
    @Param("runwayId") runwayId: string,
  ): Promise<RunwayStatusChange[]> {
    return this.runways.history(airport.id, runwayId);
  }
}
