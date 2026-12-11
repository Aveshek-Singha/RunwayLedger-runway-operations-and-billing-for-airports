import { Module } from "@nestjs/common";
import { InvoiceJobs } from "./invoice-jobs";
import { InvoicesController } from "./invoices.controller";
import { InvoicesService } from "./invoices.service";
import { CreditNotesService } from "./credit-notes.service";

@Module({ controllers: [InvoicesController], providers: [InvoicesService, CreditNotesService, InvoiceJobs], exports: [InvoiceJobs] })
export class InvoicesModule {}
