/**
 * The queue the pricing worker reads.
 *
 * It can be renamed with `INVOICE_PRICING_QUEUE` so a test run uses a queue of its own:
 * two workers on one queue race for the same jobs, and the test then cannot tell which
 * worker settled a job. The default is the production queue name.
 *
 * Row-level security reads the same name from the `app.invoice_pricing_queue` session
 * setting, so a tenant transaction may enqueue a pricing job and nothing else.
 */
export const INVOICE_PRICING_QUEUE = process.env.INVOICE_PRICING_QUEUE ?? "price-arrival-invoice";
