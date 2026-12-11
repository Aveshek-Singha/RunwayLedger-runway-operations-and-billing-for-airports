import { Module } from "@nestjs/common";
import { InvoiceJobs } from "./invoice-jobs";
import { InvoicesController } from "./invoices.controller";
import { InvoicesService } from "./invoices.service";
import { CreditNotesService } from "./credit-notes.service";
import { PaymentsService } from "./payments.service";

@Module({
  controllers: [InvoicesController],
  providers: [InvoicesService, CreditNotesService, InvoiceJobs, PaymentsService],
  exports: [InvoiceJobs],
})
export class InvoicesModule {}
