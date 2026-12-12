import { z } from "zod";
import type { DraftInvoice, InvoicePricing } from "./invoices";

const reason = z.string().trim().min(1).max(500);
const idempotencyKey = z.uuid();
const expectedLatestCreditNoteNumber = z.int().positive().nullable().optional();

export const issueCreditNoteSchema = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("full"), reason, idempotencyKey, expectedLatestCreditNoteNumber }),
  z.strictObject({ mode: z.literal("amount"), amountMinor: z.int().positive(), reason, idempotencyKey, expectedLatestCreditNoteNumber }),
  z.strictObject({
    mode: z.literal("lines"),
    lineKeys: z.array(z.string().max(64)).min(1).refine(
      (keys) => new Set(keys).size === keys.length, "Select each Invoice line only once.",
    ),
    reason,
    idempotencyKey,
    expectedLatestCreditNoteNumber,
  }),
]);
export type IssueCreditNoteInput = z.infer<typeof issueCreditNoteSchema>;

export const creditNoteSchema = z.object({
  id: z.uuid(),
  invoiceId: z.uuid(),
  invoiceNumber: z.int().positive(),
  creditNoteNumber: z.int().positive(),
  currency: z.enum(["BDT", "USD"]),
  amountMinor: z.int().positive(),
  lineKeys: z.array(z.string()),
  reason,
  issuedAt: z.iso.datetime(),
});
export type CreditNote = z.infer<typeof creditNoteSchema>;

/** Identify positive charge lines in the immutable issued Invoice. VAT is a separate total. */
export function creditableInvoiceLines(pricing: InvoicePricing, manualLines: DraftInvoice["manualLines"]) {
  return [
    ...pricing.lines.map(({ type, amountMinor }, index) => ({ key: `tariff:${index}`, label: type, amountMinor })),
    ...manualLines.flatMap(({ id, description, amountMinor, removed }) =>
      removed || amountMinor === null ? [] : [{ key: `manual:${id}`, label: description, amountMinor }],
    ),
  ].filter(({ amountMinor }) => amountMinor > 0);
}
