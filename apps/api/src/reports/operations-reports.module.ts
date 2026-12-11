import { Module } from "@nestjs/common";
import { ArrivalsModule } from "../arrivals/arrivals.module";
import { OperationsReportsController } from "./operations-reports.controller";
import { OperationsReportsService } from "./operations-reports.service";

@Module({ imports: [ArrivalsModule], controllers: [OperationsReportsController], providers: [OperationsReportsService] })
export class OperationsReportsModule {}
