import { Module } from "@nestjs/common";
import { AirportRegistryModule } from "./airport-registry/airport-registry.module";
import { AircraftTypesModule } from "./aircraft-types/aircraft-types.module";
import { AirportsModule } from "./airports/airports.module";
import { ArrivalsModule } from "./arrivals/arrivals.module";
import { AuthModule } from "./auth";
import { ExchangeRatesModule } from "./exchange-rates/exchange-rates.module";
import { HealthController } from "./health/health.controller";
import { InvoicesModule } from "./invoices/invoices.module";
import { PrismaModule } from "./prisma/prisma.module";
import { RunwayConfigurationModule } from "./runway-configuration/runway-configuration.module";
import { TariffsModule } from "./tariffs/tariffs.module";
import { TenancyModule } from "./tenancy";

@Module({
  imports: [
    PrismaModule, AuthModule, TenancyModule, AirportsModule, RunwayConfigurationModule, AircraftTypesModule,
    AirportRegistryModule, TariffsModule, ExchangeRatesModule, ArrivalsModule, InvoicesModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
