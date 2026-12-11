import { Body, Controller, Get, HttpCode, Param, Post, Query, StreamableFile } from "@nestjs/common";
import {
  type AddInvoiceLineInput, type InvoiceListQuery, type RemoveInvoiceLineInput,
  addInvoiceLineSchema, invoiceListQuerySchema, removeInvoiceLineSchema,
} from "@runwayledger/contracts";
import { RequireAirportRoles } from "../airports/airport-role.guard";
import { AuditActorId } from "../audit/audit-log";
import { ZodBody } from "../common/zod-body.pipe";
import { type ActiveAirport, AirportScoped, CurrentAirport } from "../tenancy";
import { InvoicesService } from "./invoices.service";

@RequireAirportRoles("finance")
@AirportScoped()
@Controller("airports/:airportId/invoices")
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get()
  list(
    @CurrentAirport() airport: ActiveAirport,
    @Query(new ZodBody(invoiceListQuerySchema)) filters: InvoiceListQuery,
  ) {
    return this.invoices.list(airport.id, filters);
  }

  @Post(":id/issue")
  @HttpCode(200)
  issue(
    @CurrentAirport() airport: ActiveAirport,
    @Param("id") id: string,
    @AuditActorId() actorId: string,
  ) {
    return this.invoices.issue(airport.id, id, actorId);
  }

  @Get(":id/pdf")
  async pdf(@CurrentAirport() airport: ActiveAirport, @Param("id") id: string) {
    const file = await this.invoices.pdf(airport.id, id);
    return new StreamableFile(file.bytes, {
      type: "application/pdf",
      disposition: `attachment; filename="${file.fileName}"`,
    });
  }

  @Post(":id/reprice")
  @HttpCode(200)
  async reprice(@CurrentAirport() airport: ActiveAirport, @Param("id") id: string) {
    await this.invoices.reprice(airport.id, id);
    return { id };
  }

  @Post(":id/manual-lines")
  addLine(
    @CurrentAirport() airport: ActiveAirport, @Param("id") id: string, @AuditActorId() actorId: string,
    @Body(new ZodBody(addInvoiceLineSchema)) input: AddInvoiceLineInput,
  ) {
    return this.invoices.addLine(airport.id, id, actorId, input);
  }

  @Post(":id/manual-lines/:lineId/remove")
  @HttpCode(200)
  removeLine(
    @CurrentAirport() airport: ActiveAirport, @Param("id") id: string, @Param("lineId") lineId: string,
    @AuditActorId() actorId: string, @Body(new ZodBody(removeInvoiceLineSchema)) input: RemoveInvoiceLineInput,
  ) {
    return this.invoices.removeLine(airport.id, id, lineId, actorId, input.reason);
  }
}
