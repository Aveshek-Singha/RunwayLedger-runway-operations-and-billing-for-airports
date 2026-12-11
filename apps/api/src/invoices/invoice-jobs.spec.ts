import "reflect-metadata";
import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { NotFoundException } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InvoicesService } from "./invoices.service";
import { InvoiceJobs } from "./invoice-jobs";
import { INVOICE_PRICING_QUEUE } from "./pricing-queue";
import { isPermanentPricingFailure } from "./pricing-failures";
import { PrismaService } from "../prisma/prisma.service";
import { TenantDatabase } from "../tenancy";
import { bootApp } from "../test/http";

const QUEUE = INVOICE_PRICING_QUEUE;

type JobRow = {
  id: string;
  state: string;
  retry_count: number;
  data: { airportId: string; invoiceId: string };
};

/**
 * The pricing queue must not be held hostage by work that can never succeed. A job
 * whose Airport or Invoice has been deleted is finished work, not a failure: retrying
 * it forever occupies the worker and starves valid pricing work queued behind it.
 *
 * These rules are pure, so they are checked without a database.
 */
describe("Permanent pricing failures", () => {
  it("treats a missing Airport as finished work, not a retryable failure", () => {
    expect(isPermanentPricingFailure(new NotFoundException("Airport not found"))).toBe(true);
  });

  it("treats a missing Invoice as finished work, not a retryable failure", () => {
    expect(isPermanentPricingFailure(new NotFoundException("Invoice not found at this Airport"))).toBe(true);
  });

  it("treats any other failure as retryable", () => {
    expect(isPermanentPricingFailure(new Error("database is unavailable"))).toBe(false);
  });
});

describe.skipIf(!process.env.DATABASE_URL)("Invoice pricing jobs", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let database: TenantDatabase;
  let jobs: InvoiceJobs;
  let invoices: InvoicesService;

  beforeAll(async () => {
    app = await bootApp();
    prisma = app.get(PrismaService);
    database = app.get(TenantDatabase);
    jobs = app.get(InvoiceJobs);
    invoices = app.get(InvoicesService);
  });

  afterAll(async () => {
    await app.close();
  });

  /** Reads the queue rows for the jobs queued for one Airport. */
  async function jobsFor(airportId: string): Promise<JobRow[]> {
    return prisma.$queryRaw<JobRow[]>`
      SELECT id, state, retry_count, data
      FROM pgboss.job
      WHERE name = ${QUEUE} AND data ->> 'airportId' = ${airportId}
      ORDER BY created_on
    `;
  }

  it("completes a job for a deleted Airport without retrying it", async () => {
    const airportId = randomUUID();
    await database.run(airportId, (tx) => jobs.enqueue(tx, { airportId, invoiceId: randomUUID() }));

    await expect.poll(async () => {
      const rows = await jobsFor(airportId);
      return rows[0]?.state ?? "pending";
    }, { timeout: 15000, interval: 100 }).toBe("completed");

    const [row] = await jobsFor(airportId);
    // The job finished on its first attempt: it never occupied a retry slot.
    expect(row?.retry_count).toBe(0);
  }, 30000);

  it("settles successful and failed jobs independently in the same batch", async () => {
    const airportId = randomUUID();
    const failingInvoiceId = randomUUID();
    const validInvoiceId = randomUUID();

    let releaseFailure!: () => void;
    const failurePause = new Promise<void>((resolve) => { releaseFailure = resolve; });
    let failingAttemptStarted = false;
    const pricedInvoiceIds: string[] = [];
    const original = invoices.pricePending.bind(invoices);
    invoices.pricePending = async (id: string, invoiceId: string) => {
      if (invoiceId === failingInvoiceId) {
        failingAttemptStarted = true;
        await failurePause;
        throw new Error("pricing blew up");
      }
      pricedInvoiceIds.push(invoiceId);
      return true;
    };
    try {
      // Both rows become visible together. Pause the first failing attempt and prove
      // the worker claimed both jobs before allowing the batch handler to settle.
      await database.run(airportId, async (tx) => {
        await jobs.enqueue(tx, { airportId, invoiceId: failingInvoiceId });
        await jobs.enqueue(tx, { airportId, invoiceId: validInvoiceId });
      });
      await expect.poll(async () => {
        const rows = await jobsFor(airportId);
        return failingAttemptStarted && rows.filter((row) => row.state === "active").length;
      }, { timeout: 15000, interval: 100 }).toBe(2);
      releaseFailure();

      // The failed job retries, while the successful job completes without a retry.
      await expect.poll(async () => {
        const rows = await jobsFor(airportId);
        const failed = rows.find((row) => row.data.invoiceId === failingInvoiceId);
        return failed?.state ?? "pending";
      }, { timeout: 15000, interval: 100 }).toBe("retry");

      // The healthy Invoice behind it is priced, and its job is not retried.
      await expect.poll(async () => {
        const rows = await jobsFor(airportId);
        const valid = rows.find((row) => row.data.invoiceId === validInvoiceId);
        return valid?.state ?? "pending";
      }, { timeout: 15000, interval: 100 }).toBe("completed");
    } finally {
      releaseFailure();
      invoices.pricePending = original;
    }

    const rows = await jobsFor(airportId);
    const valid = rows.find((row) => row.data.invoiceId === validInvoiceId);
    expect(valid?.retry_count).toBe(0);
    expect(pricedInvoiceIds).toContain(validInvoiceId);
  }, 30000);
});
