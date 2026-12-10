import { createHash } from "node:crypto";
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { fromPrisma, PgBoss } from "pg-boss";
import type { TenantTransaction } from "../tenancy";
import { InvoicesService } from "./invoices.service";

const queue = "price-arrival-invoice";
type InvoiceJob = { airportId: string; invoiceId: string };

function successorId(jobId: string): string {
  const hex = createHash("sha256").update(jobId).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

@Injectable()
export class InvoiceJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(InvoiceJobs.name);
  private readonly boss = new PgBoss({ connectionString: process.env.DATABASE_URL, migrate: false, schedule: false });

  constructor(private readonly invoices: InvoicesService) {}

  async onModuleInit(): Promise<void> {
    this.boss.on("error", (error) => this.logger.error(error.message));
    await this.boss.start();
    try {
      await this.boss.createQueue(queue, { retryLimit: 12, retryDelay: 10, retentionSeconds: 31536000 });
      await this.boss.work<InvoiceJob>(queue, { pollingIntervalSeconds: 1 }, async ([job]) => {
        if (!job) return;
        const priced = await this.invoices.pricePending(job.data.airportId, job.data.invoiceId);
        if (!priced) {
          // The same job retry must never produce two successors.
          await this.boss.send(queue, job.data, { id: successorId(job.id), startAfter: 5 });
        }
      });
    } catch (error) {
      await this.boss.stop();
      throw error;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.boss.stop();
  }

  async enqueue(tx: TenantTransaction, data: InvoiceJob): Promise<void> {
    const id = await this.boss.send(queue, data, { db: fromPrisma(tx) });
    if (!id) throw new Error("Could not enqueue Arrival Invoice pricing");
  }
}
