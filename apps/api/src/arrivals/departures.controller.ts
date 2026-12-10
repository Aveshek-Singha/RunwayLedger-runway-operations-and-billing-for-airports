import { Body, Controller, Get, HttpCode, Param, Post } from "@nestjs/common";
import {
  type ClearForTakeoffInput, clearForTakeoffSchema, type Departure, type DepartureOperations,
  type RequestTakeoffInput, requestTakeoffSchema, type WaitAtStandInput, waitAtStandSchema,
} from "@runwayledger/contracts";
import { RequireAirportRoles } from "../airports/airport-role.guard";
import { AuditActorId } from "../audit/audit-log";
import { ZodBody } from "../common/zod-body.pipe";
import { type ActiveAirport, AirportScoped, CurrentAirport } from "../tenancy";
import { DeparturesService } from "./departures.service";

@RequireAirportRoles("atc")
@AirportScoped()
@Controller("airports/:airportId/departures")
export class DeparturesController {
  constructor(private readonly departures: DeparturesService) {}

  @Get()
  operations(@CurrentAirport() airport: ActiveAirport): Promise<DepartureOperations> {
    return this.departures.operations(airport.id);
  }

  @Post("request-takeoff")
  requestTakeoff(
    @CurrentAirport() airport: ActiveAirport,
    @AuditActorId() actorId: string,
    @Body(new ZodBody(requestTakeoffSchema)) input: RequestTakeoffInput,
  ): Promise<Departure> {
    return this.departures.requestTakeoff(airport.id, actorId, input);
  }

  @Post(":movementId/wait-at-stand")
  @HttpCode(200)
  waitAtStand(
    @CurrentAirport() airport: ActiveAirport,
    @Param("movementId") movementId: string,
    @AuditActorId() actorId: string,
    @Body(new ZodBody(waitAtStandSchema)) input: WaitAtStandInput,
  ): Promise<Departure> {
    return this.departures.waitAtStand(airport.id, movementId, actorId, input.delayReason);
  }

  @Post(":movementId/clear-for-takeoff")
  @HttpCode(200)
  clearForTakeoff(
    @CurrentAirport() airport: ActiveAirport,
    @Param("movementId") movementId: string,
    @AuditActorId() actorId: string,
    @Body(new ZodBody(clearForTakeoffSchema)) input: ClearForTakeoffInput,
  ): Promise<Departure> {
    return this.departures.clearForTakeoff(airport.id, movementId, actorId, input.runwayId);
  }

  @Post(":movementId/record-departure")
  @HttpCode(200)
  recordDeparture(
    @CurrentAirport() airport: ActiveAirport,
    @Param("movementId") movementId: string,
    @AuditActorId() actorId: string,
  ): Promise<Departure> {
    return this.departures.recordDeparture(airport.id, movementId, actorId);
  }
}
