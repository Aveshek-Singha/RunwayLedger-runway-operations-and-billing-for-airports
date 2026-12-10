import { Module } from "@nestjs/common";
import { AirportsModule } from "./airports/airports.module";
import { AuthModule } from "./auth";
import { HealthController } from "./health/health.controller";
import { PrismaModule } from "./prisma/prisma.module";
import { RunwayConfigurationModule } from "./runway-configuration/runway-configuration.module";
import { TenancyModule } from "./tenancy";

@Module({
  imports: [PrismaModule, AuthModule, TenancyModule, AirportsModule, RunwayConfigurationModule],
  controllers: [HealthController],
})
export class AppModule {}
