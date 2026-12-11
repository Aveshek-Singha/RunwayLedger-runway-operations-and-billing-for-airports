import { Controller, Get, Header, Param, Query } from "@nestjs/common";
import { OPERATIONS_REPORT_ROLES, operationsReportKind, reportQuerySchema, type OperationsReportKind, type ReportQuery } from "@runwayledger/contracts";
import { RequireAirportRoles } from "../airports/airport-role.guard";
import { ZodBody } from "../common/zod-body.pipe";
import { type ActiveAirport, AirportScoped, CurrentAirport } from "../tenancy";
import { OperationsReportsService } from "./operations-reports.service";
import { reportResponse } from "./report-export";

@RequireAirportRoles(...OPERATIONS_REPORT_ROLES)
@AirportScoped()
@Controller("airports/:airportId/reports")
export class OperationsReportsController {
  constructor(private readonly reports: OperationsReportsService) {}

  @Get("options")
  options(@CurrentAirport() airport: ActiveAirport) {
    return this.reports.options(airport.id);
  }

  @Get(":kind")
  @Header("Cache-Control", "private, no-store")
  async get(
    @CurrentAirport() airport: ActiveAirport,
    @Param("kind", new ZodBody(operationsReportKind)) kind: OperationsReportKind,
    @Query(new ZodBody(reportQuerySchema)) query: ReportQuery,
  ) {
    const report = await this.reports.get(airport.id, kind, query);
    return reportResponse(report, kind, query.format);
  }
}
