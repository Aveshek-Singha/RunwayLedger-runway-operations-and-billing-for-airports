import { Module } from "@nestjs/common";
import { AuditLogController } from "../audit/audit-log.controller";
import { ConfigurationClock } from "./configuration-clock";
import { OperatingHoursController } from "./operating-hours.controller";
import { OperatingHoursService } from "./operating-hours.service";
import { RunwaysController } from "./runways.controller";
import { RunwaysService } from "./runways.service";

@Module({
  controllers: [RunwaysController, OperatingHoursController, AuditLogController],
  providers: [ConfigurationClock, RunwaysService, OperatingHoursService],
})
export class RunwayConfigurationModule {}
