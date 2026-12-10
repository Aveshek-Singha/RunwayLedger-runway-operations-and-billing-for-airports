import { Body, Controller, Get, HttpCode, Param, Post } from "@nestjs/common";
import {
  type Arrival,
  type ArrivalOptions,
  type AssignStandInput,
  assignStandSchema,
  type ClearToLandInput,
  clearToLandSchema,
  type HoldArrivalInput,
  holdArrivalSchema,
  type RequestLandingInput,
  requestLandingSchema,
} from "@runwayledger/contracts";
import { RequireAirportRoles } from "../airports/airport-role.guard";
import { AuditActorId } from "../audit/audit-log";
import { ZodBody } from "../common/zod-body.pipe";
import { type ActiveAirport, AirportScoped, CurrentAirport } from "../tenancy";
import { ArrivalsService } from "./arrivals.service";

@RequireAirportRoles("atc")
@AirportScoped()
@Controller("airports/:airportId/arrivals")
export class ArrivalsController {
  constructor(private readonly arrivals: ArrivalsService) {}

  @Get()
  list(@CurrentAirport() airport: ActiveAirport): Promise<Arrival[]> {
    return this.arrivals.list(airport.id);
  }

  @Get("options")
  options(@CurrentAirport() airport: ActiveAirport): Promise<ArrivalOptions> {
    return this.arrivals.options(airport.id);
  }

  @Post("request-landing")
  requestLanding(
    @CurrentAirport() airport: ActiveAirport,
    @AuditActorId() actorId: string,
    @Body(new ZodBody(requestLandingSchema)) input: RequestLandingInput,
  ): Promise<Arrival> {
    return this.arrivals.requestLanding(airport.id, actorId, input);
  }

  @Post(":movementId/hold")
  @HttpCode(200)
  hold(
    @CurrentAirport() airport: ActiveAirport,
    @Param("movementId") movementId: string,
    @AuditActorId() actorId: string,
    @Body(new ZodBody(holdArrivalSchema)) input: HoldArrivalInput,
  ): Promise<Arrival> {
    return this.arrivals.hold(airport.id, movementId, actorId, input.delayReason);
  }

  @Post(":movementId/clear-to-land")
  @HttpCode(200)
  clearToLand(
    @CurrentAirport() airport: ActiveAirport,
    @Param("movementId") movementId: string,
    @AuditActorId() actorId: string,
    @Body(new ZodBody(clearToLandSchema)) input: ClearToLandInput,
  ): Promise<Arrival> {
    return this.arrivals.clearToLand(airport.id, movementId, actorId, input.runwayId);
  }

  @Post(":movementId/record-landing")
  @HttpCode(200)
  recordLanding(
    @CurrentAirport() airport: ActiveAirport,
    @Param("movementId") movementId: string,
    @AuditActorId() actorId: string,
  ): Promise<Arrival> {
    return this.arrivals.recordLanding(airport.id, movementId, actorId);
  }

  @Post(":movementId/assign-stand")
  @HttpCode(200)
  assignStand(
    @CurrentAirport() airport: ActiveAirport,
    @Param("movementId") movementId: string,
    @AuditActorId() actorId: string,
    @Body(new ZodBody(assignStandSchema)) input: AssignStandInput,
  ): Promise<Arrival> {
    return this.arrivals.assignStand(airport.id, movementId, actorId, input.standId);
  }
}
