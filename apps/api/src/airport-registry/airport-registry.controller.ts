import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import {
  type Aircraft, type AircraftInput, aircraftInputSchema, AIRPORT_ADMIN_ROLE,
  type ChangeAircraftInput, changeAircraftSchema, type ChangeOperatorInput, changeOperatorSchema,
  includeRetiredRegistryRecordsSchema,
  type Operator, type OperatorInput, operatorInputSchema, type Stand, type StandInput, standInputSchema,
} from "@runwayledger/contracts";
import { RequireAirportRoles } from "../airports/airport-role.guard";
import { AuditActorId } from "../audit/audit-log";
import { ZodBody } from "../common/zod-body.pipe";
import { type ActiveAirport, AirportScoped, CurrentAirport } from "../tenancy";
import { AirportRegistryService } from "./airport-registry.service";

@RequireAirportRoles(AIRPORT_ADMIN_ROLE)
@AirportScoped()
@Controller("airports/:airportId")
export class AirportRegistryController {
  constructor(private readonly registry: AirportRegistryService) {}

  @Get("stands")
  listStands(
    @CurrentAirport() airport: ActiveAirport,
    @Query("includeRetired", new ZodBody(includeRetiredRegistryRecordsSchema)) includeRetired: boolean,
  ): Promise<Stand[]> {
    return this.registry.listStands(airport.id, includeRetired);
  }

  @Post("stands")
  createStand(
    @CurrentAirport() airport: ActiveAirport,
    @AuditActorId() actorId: string,
    @Body(new ZodBody(standInputSchema)) input: StandInput,
  ): Promise<Stand> {
    return this.registry.createStand({ airportId: airport.id, actorId }, input);
  }

  @Patch("stands/:id")
  changeStand(
    @CurrentAirport() airport: ActiveAirport,
    @AuditActorId() actorId: string,
    @Param("id") id: string,
    @Body(new ZodBody(standInputSchema)) input: StandInput,
  ): Promise<Stand> {
    return this.registry.changeStand({ airportId: airport.id, actorId }, id, input);
  }

  @Post("stands/:id/retire")
  @HttpCode(200)
  retireStand(@CurrentAirport() airport: ActiveAirport, @AuditActorId() actorId: string, @Param("id") id: string): Promise<Stand> {
    return this.registry.retireStand({ airportId: airport.id, actorId }, id);
  }

  @Get("operators")
  listOperators(
    @CurrentAirport() airport: ActiveAirport,
    @Query("includeRetired", new ZodBody(includeRetiredRegistryRecordsSchema)) includeRetired: boolean,
  ): Promise<Operator[]> {
    return this.registry.listOperators(airport.id, includeRetired);
  }

  @Post("operators")
  createOperator(
    @CurrentAirport() airport: ActiveAirport,
    @AuditActorId() actorId: string,
    @Body(new ZodBody(operatorInputSchema)) input: OperatorInput,
  ): Promise<Operator> {
    return this.registry.createOperator({ airportId: airport.id, actorId }, input);
  }

  @Patch("operators/:id")
  changeOperator(
    @CurrentAirport() airport: ActiveAirport,
    @AuditActorId() actorId: string,
    @Param("id") id: string,
    @Body(new ZodBody(changeOperatorSchema)) input: ChangeOperatorInput,
  ): Promise<Operator> {
    return this.registry.changeOperator({ airportId: airport.id, actorId }, id, input);
  }

  @Post("operators/:id/retire")
  @HttpCode(200)
  retireOperator(
    @CurrentAirport() airport: ActiveAirport, @AuditActorId() actorId: string, @Param("id") id: string,
  ): Promise<Operator> {
    return this.registry.retireOperator({ airportId: airport.id, actorId }, id);
  }

  @Get("aircraft")
  listAircraft(
    @CurrentAirport() airport: ActiveAirport,
    @Query("includeRetired", new ZodBody(includeRetiredRegistryRecordsSchema)) includeRetired: boolean,
  ): Promise<Aircraft[]> {
    return this.registry.listAircraft(airport.id, includeRetired);
  }

  @Post("aircraft")
  createAircraft(
    @CurrentAirport() airport: ActiveAirport,
    @AuditActorId() actorId: string,
    @Body(new ZodBody(aircraftInputSchema)) input: AircraftInput,
  ): Promise<Aircraft> {
    return this.registry.createAircraft({ airportId: airport.id, actorId }, input);
  }

  @Patch("aircraft/:id")
  changeAircraft(
    @CurrentAirport() airport: ActiveAirport,
    @AuditActorId() actorId: string,
    @Param("id") id: string,
    @Body(new ZodBody(changeAircraftSchema)) input: ChangeAircraftInput,
  ): Promise<Aircraft> {
    return this.registry.changeAircraft({ airportId: airport.id, actorId }, id, input);
  }

  @Post("aircraft/:id/retire")
  @HttpCode(200)
  retireAircraft(
    @CurrentAirport() airport: ActiveAirport, @AuditActorId() actorId: string, @Param("id") id: string,
  ): Promise<Aircraft> {
    return this.registry.retireAircraft({ airportId: airport.id, actorId }, id);
  }
}
