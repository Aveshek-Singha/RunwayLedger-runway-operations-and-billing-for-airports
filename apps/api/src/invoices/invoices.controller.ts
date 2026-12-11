import { Body, Controller, Get, HttpCode, Param, Post, Query, StreamableFile } from "@nestjs/common";
import {
  type AddInvoiceLineInput, type InvoiceListQuery, type RemoveInvoiceLineInput,
  addInvoiceLineSchema, invoiceListQuerySchema, removeInvoiceLineSchema, type IssueCreditNoteInput, issueCreditNoteSchema,
  recordPaymentSchema, type RecordPaymentInput,
} from "@runwayledger/contracts";
import { RequireAirportRoles } from "../airports/airport-role.guard";
import { AuditActorId } from "../audit/audit-log";
import { ZodBody } from "../common/zod-body.pipe";
import { type ActiveAirport, AirportScoped, CurrentAirport } from "../tenancy";
import { InvoicesService } from "./invoices.service";
import { CreditNotesService } from "./credit-notes.service";
import { PaymentsService } from "./payments.service";

@RequireAirportRoles("finance")
@AirportScoped()
@Controller("airports/:airportId/invoices")
export class InvoicesController {
  constructor(
    private readonly invoices: InvoicesService,
    private readonly creditNotes: CreditNotesService,
    private readonly payments: PaymentsService,
  ) {}

  @Post(":id/payments")
  recordPayment(
    @CurrentAirport() airport: ActiveAirport, @Param("id") id: string, @AuditActorId() actorId: string,
    @Body(new ZodBody(recordPaymentSchema)) input: RecordPaymentInput,
  ) {
    return this.payments.record(airport.id, id, actorId, input);
  }

  @Get("balances")
  balances(@CurrentAirport() airport: ActiveAirport) {
    return this.payments.balances(airport.id);
  }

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

  @Post(":id/credit-notes")
  issueCreditNote(
    @CurrentAirport() airport: ActiveAirport, @Param("id") id: string, @AuditActorId() actorId: string,
    @Body(new ZodBody(issueCreditNoteSchema)) input: IssueCreditNoteInput,
  ) {
    return this.creditNotes.issue(airport.id, id, actorId, input);
  }

  @Get(":id/credit-notes")
  listCreditNotes(@CurrentAirport() airport: ActiveAirport, @Param("id") id: string) {
    return this.creditNotes.list(airport.id, id);
  }

  @Get(":id/credit-notes/:noteId/pdf")
  async creditNotePdf(
    @CurrentAirport() airport: ActiveAirport, @Param("id") id: string, @Param("noteId") noteId: string,
  ) {
    const { fileName, bytes } = await this.creditNotes.pdf(airport.id, id, noteId);
    return new StreamableFile(bytes, { type: "application/pdf", disposition: `attachment; filename="${fileName}"` });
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
