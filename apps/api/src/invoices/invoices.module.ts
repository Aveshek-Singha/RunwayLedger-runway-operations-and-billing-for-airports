import { Module } from "@nestjs/common";
import { InvoiceJobs } from "./invoice-jobs";
import { InvoicesController } from "./invoices.controller";
import { InvoicesService } from "./invoices.service";

@Module({ controllers: [InvoicesController], providers: [InvoicesService, InvoiceJobs], exports: [InvoiceJobs] })
export class InvoicesModule {}
