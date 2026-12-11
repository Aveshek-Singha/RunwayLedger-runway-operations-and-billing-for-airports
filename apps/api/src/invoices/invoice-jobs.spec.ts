import "reflect-metadata";
import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { NotFoundException } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InvoiceJobs } from "./invoice-jobs";
import { isPermanentPricingFailure } from "./pricing-failures";
import { PrismaService } from "../prisma/prisma.service";
import { TenantDatabase } from "../tenancy";
import { bootApp } from "../test/http";

const QUEUE = "price-arrival-invoice";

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
 */
describe("Invoice pricing jobs", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let database: TenantDatabase;
  let jobs: InvoiceJobs;

  beforeAll(async () => {
    app = await bootApp();
    prisma = app.get(PrismaService);
    database = app.get(TenantDatabase);
    jobs = app.get(InvoiceJobs);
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

  it("treats a missing Airport as finished work, not a retryable failure", () => {
    expect(isPermanentPricingFailure(new NotFoundException("Airport not found"))).toBe(true);
  });

  it("treats any other failure as retryable", () => {
    expect(isPermanentPricingFailure(new Error("database is unavailable"))).toBe(false);
  });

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
});
