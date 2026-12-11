import { Controller, Get, Header, Param, Query } from "@nestjs/common";
import { REVENUE_REPORT_ROLES, revenueReportKind, reportQuerySchema, type RevenueReportKind, type ReportQuery } from "@runwayledger/contracts";
import { RequireAirportRoles } from "../airports/airport-role.guard";
import { ZodBody } from "../common/zod-body.pipe";
import { type ActiveAirport, AirportScoped, CurrentAirport } from "../tenancy";
import { reportResponse } from "./report-export";
import { RevenueReportsService } from "./revenue-reports.service";

@RequireAirportRoles(...REVENUE_REPORT_ROLES)
@AirportScoped()
@Controller("airports/:airportId/reports/revenue")
export class RevenueReportsController {
  constructor(private readonly reports: RevenueReportsService) {}

  @Get("options")
  @Header("Cache-Control", "private, no-store")
  options(@CurrentAirport() airport: ActiveAirport) {
    return this.reports.options(airport.id);
  }

  @Get(":kind")
  @Header("Cache-Control", "private, no-store")
  async get(
    @CurrentAirport() airport: ActiveAirport,
    @Param("kind", new ZodBody(revenueReportKind)) kind: RevenueReportKind,
    @Query(new ZodBody(reportQuerySchema)) query: ReportQuery,
  ) {
    return reportResponse(await this.reports.get(airport.id, kind, query), kind, query.format);
  }
}
