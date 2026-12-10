import { Body, Controller, Get, Param, Patch, Post, Query } from "@nestjs/common";
import {
  AIRPORT_ADMIN_ROLE, type ChangeTariffVersionInput, changeTariffVersionSchema, type CreateTariffVersionInput,
  createTariffVersionSchema, tariffLookupInstantSchema, type TariffVersion,
} from "@runwayledger/contracts";
import { RequireAirportRoles } from "../airports/airport-role.guard";
import { AuditActorId } from "../audit/audit-log";
import { ZodBody } from "../common/zod-body.pipe";
import { type ActiveAirport, AirportScoped, CurrentAirport } from "../tenancy";
import { TariffsService } from "./tariffs.service";

@RequireAirportRoles(AIRPORT_ADMIN_ROLE)
@AirportScoped()
@Controller("airports/:airportId/tariff-versions")
export class TariffsController {
  constructor(private readonly tariffs: TariffsService) {}

  @Get()
  list(@CurrentAirport() airport: ActiveAirport): Promise<TariffVersion[]> {
    return this.tariffs.list(airport.id);
  }

  @Get("effective")
  getAt(
    @CurrentAirport() airport: ActiveAirport,
    @Query("at", new ZodBody(tariffLookupInstantSchema)) at: string,
  ): Promise<TariffVersion> {
    return this.tariffs.getAt(airport.id, at);
  }

  @Post()
  create(
    @CurrentAirport() airport: ActiveAirport, @AuditActorId() actorId: string,
    @Body(new ZodBody(createTariffVersionSchema)) input: CreateTariffVersionInput,
  ): Promise<TariffVersion> {
    return this.tariffs.create(airport.id, actorId, input);
  }

  @Patch(":id")
  change(
    @CurrentAirport() airport: ActiveAirport, @AuditActorId() actorId: string, @Param("id") id: string,
    @Body(new ZodBody(changeTariffVersionSchema)) input: ChangeTariffVersionInput,
  ): Promise<TariffVersion> {
    return this.tariffs.change(airport.id, id, actorId, input);
  }
}
