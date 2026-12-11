import { Module } from "@nestjs/common";
import { ArrivalsModule } from "../arrivals/arrivals.module";
import { ConfigurationClock } from "../runway-configuration/configuration-clock";
import { OperationsReportsController } from "./operations-reports.controller";
import { OperationsReportsService } from "./operations-reports.service";
import { RevenueReportsController } from "./revenue-reports.controller";
import { RevenueReportsService } from "./revenue-reports.service";

@Module({
  imports: [ArrivalsModule],
  controllers: [OperationsReportsController, RevenueReportsController],
  providers: [OperationsReportsService, RevenueReportsService, ConfigurationClock],
})
export class OperationsReportsModule {}
