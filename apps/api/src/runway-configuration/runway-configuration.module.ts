import { Module } from "@nestjs/common";
import { AuditLogController } from "../audit/audit-log.controller";
import { ConfigurationClock } from "./configuration-clock";
import { RunwaysController } from "./runways.controller";
import { RunwaysService } from "./runways.service";

@Module({
  controllers: [RunwaysController, AuditLogController],
  providers: [ConfigurationClock, RunwaysService],
})
export class RunwayConfigurationModule {}
