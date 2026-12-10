import { Module } from "@nestjs/common";
import { AirportRegistryModule } from "./airport-registry/airport-registry.module";
import { AircraftTypesModule } from "./aircraft-types/aircraft-types.module";
import { AirportsModule } from "./airports/airports.module";
import { AuthModule } from "./auth";
import { HealthController } from "./health/health.controller";
import { PrismaModule } from "./prisma/prisma.module";
import { RunwayConfigurationModule } from "./runway-configuration/runway-configuration.module";
import { TariffsModule } from "./tariffs/tariffs.module";
import { TenancyModule } from "./tenancy";

@Module({
  imports: [
    PrismaModule, AuthModule, TenancyModule, AirportsModule, RunwayConfigurationModule, AircraftTypesModule,
    AirportRegistryModule, TariffsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
