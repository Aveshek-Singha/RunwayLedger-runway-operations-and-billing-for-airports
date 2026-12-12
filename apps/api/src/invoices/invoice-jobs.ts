import { createHash } from "node:crypto";
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { fromPrisma, PgBoss, type JobResult } from "pg-boss";
import type { TenantTransaction } from "../tenancy";
import { InvoicesService } from "./invoices.service";
import { isPermanentPricingFailure } from "./pricing-failures";
import { INVOICE_PRICING_QUEUE } from "./pricing-queue";

type InvoiceJob = { airportId: string; invoiceId: string };

/**
 * How many jobs one poll fetches. pg-boss fetches a single job per polling cycle by
 * default, so a backlog of stale work drains at about one job per second and a
 * freshly queued Invoice waits behind all of it. Fetching a batch lets the worker
 * clear the backlog in a few rounds, so new pricing work is not starved.
 */
const BATCH_SIZE = 20;

/**
 * How often the worker looks for work, in seconds. The queue is cheap to poll and
 * latency matters: an Invoice is only a draft once its pricing job has run, so a
 * slow poll shows up directly in the product.
 */
const POLLING_INTERVAL_SECONDS = 1;

/**
 * How long a pricing job waits before it is tried again when the Invoice cannot be
 * priced yet (no Tariff version covers the Movement's date, or no Exchange rate
 * covers a USD Invoice). The job itself succeeds, so it never occupies a retry slot;
 * it hands its work to a successor that starts after this delay.
 */
const DEFERRED_RETRY_SECONDS = 5;

function successorId(jobId: string): string {
  const hex = createHash("sha256").update(jobId).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

@Injectable()
export class InvoiceJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(InvoiceJobs.name);
  // The worker uses a direct connection. Enqueue still uses the Movement's transaction.
  private readonly boss = new PgBoss({ connectionString: process.env.DIRECT_DATABASE_URL, migrate: false, schedule: false });

  constructor(private readonly invoices: InvoicesService) {}

  async onModuleInit(): Promise<void> {
    this.boss.on("error", (error) => this.logger.error(error.message));
    await this.boss.start();
    try {
      await this.boss.createQueue(INVOICE_PRICING_QUEUE, { retryLimit: 12, retryDelay: 10, retentionSeconds: 31536000 });
      await this.boss.work<InvoiceJob>(
        INVOICE_PRICING_QUEUE,
        {
          pollingIntervalSeconds: POLLING_INTERVAL_SECONDS,
          batchSize: BATCH_SIZE,
          // Settle each job on its own. A batch handler that throws fails every job it
          // was given, including the ones it never reached, so one broken Invoice would
          // consume the retries of healthy ones and leave them pending.
          perJobResults: true,
        },
        async (jobs) => {
          const results: JobResult[] = [];
          for (const job of jobs) {
            if (!job) continue;
            try {
              const priced = await this.priceSafely(job);
              if (!priced) {
                // The same job retry must never produce two successors.
                await this.boss.send(INVOICE_PRICING_QUEUE, job.data, {
                  id: successorId(job.id),
                  startAfter: DEFERRED_RETRY_SECONDS,
                });
              }
              results.push({ id: job.id, status: "completed" });
            } catch (error) {
              // Only this job fails and retries; the rest of the batch is unaffected.
              this.logger.error(`Pricing job ${job.id} failed: ${(error as Error).message}`);
              results.push({ id: job.id, status: "failed", output: error as Error });
            }
          }
          return results;
        },
      );
    } catch (error) {
      await this.boss.stop();
      throw error;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.boss.stop();
  }

  async enqueue(tx: TenantTransaction, data: InvoiceJob): Promise<void> {
    const id = await this.boss.send(INVOICE_PRICING_QUEUE, data, { db: fromPrisma(tx) });
    if (!id) throw new Error("Could not enqueue Arrival Invoice pricing");
  }

  /**
   * Prices a pending Invoice, and never lets a job whose Airport or Invoice has been
   * deleted retry forever: a gone Invoice is finished work, not a failure to retry.
   * Without this, jobs left behind by a deleted Airport keep failing and occupy the
   * worker, so a live Invoice waits for them.
   */
  private async priceSafely(job: { id: string; data: InvoiceJob }): Promise<boolean> {
    try {
      return await this.invoices.pricePending(job.data.airportId, job.data.invoiceId);
    } catch (error) {
      if (isPermanentPricingFailure(error)) {
        this.logger.log(`Pricing job ${job.id} skipped: its Airport or Invoice no longer exists`);
        return true;
      }
      throw error;
    }
  }
}
