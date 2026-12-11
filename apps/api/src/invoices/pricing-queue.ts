import { randomBytes } from "node:crypto";

/**
 * The queue the pricing worker reads.
 *
 * In production every process shares one queue name, so any API instance can pick up
 * work another instance queued. `INVOICE_PRICING_QUEUE` names that queue.
 *
 * A test run needs the opposite: each spec file boots its own API, and two workers on
 * one queue race for the same jobs. Whichever worker answers first settles the job, so
 * a test cannot tell whether its own worker priced an Invoice. A test process
 * therefore gets a queue of its own.
 *
 * Row-level security reads the same name from the `app.invoice_pricing_queue` session
 * setting, so a tenant transaction may enqueue a pricing job and nothing else.
 */
const PRODUCTION_QUEUE = "price-arrival-invoice";

export const INVOICE_PRICING_QUEUE = process.env.INVOICE_PRICING_QUEUE
  ?? (process.env.VITEST
    ? `price-invoice-test-${randomBytes(6).toString("hex")}`
    : PRODUCTION_QUEUE);
