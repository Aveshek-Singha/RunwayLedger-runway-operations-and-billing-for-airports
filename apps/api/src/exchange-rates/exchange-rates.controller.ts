import { Body, Controller, Get, Post, Query } from "@nestjs/common";
import { type AddExchangeRateInput, addExchangeRateSchema, exchangeRateDateSchema, type ExchangeRate } from "@runwayledger/contracts";
import { RequireAirportRoles } from "../airports/airport-role.guard";
import { AuditActorId } from "../audit/audit-log";
import { ZodBody } from "../common/zod-body.pipe";
import { type ActiveAirport, AirportScoped, CurrentAirport } from "../tenancy";
import { ExchangeRatesService } from "./exchange-rates.service";

@AirportScoped()
@Controller("airports/:airportId/exchange-rates")
export class ExchangeRatesController {
  constructor(private readonly exchangeRates: ExchangeRatesService) {}

  @Get()
  getAt(
    @CurrentAirport() airport: ActiveAirport,
    @Query("date", new ZodBody(exchangeRateDateSchema)) date: string,
  ): Promise<ExchangeRate> {
    return this.exchangeRates.getAt(airport.id, date);
  }

  @RequireAirportRoles("finance")
  @Post()
  add(
    @CurrentAirport() airport: ActiveAirport,
    @AuditActorId() actorId: string,
    @Body(new ZodBody(addExchangeRateSchema)) input: AddExchangeRateInput,
  ): Promise<ExchangeRate> {
    return this.exchangeRates.add(airport.id, actorId, input);
  }
}
