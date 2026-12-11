import { z } from "zod";

const reason = z.string().trim().min(1).max(500);
export const addInvoiceLineSchema = z.strictObject({
  description: z.string().trim().min(1).max(120),
  rateMinor: z.int().positive(),
  reason,
});
export const removeInvoiceLineSchema = z.strictObject({ reason });
export type AddInvoiceLineInput = z.infer<typeof addInvoiceLineSchema>;
export type RemoveInvoiceLineInput = z.infer<typeof removeInvoiceLineSchema>;

export const invoicePricingSchema = z.object({
  currency: z.enum(["BDT", "USD"]),
  lines: z.array(z.object({
    type: z.string(), basis: z.string(), quantity: z.number(),
    rate: z.union([
      z.object({ minorUnitsBdt: z.int() }),
      z.object({ basisPoints: z.int(), effect: z.enum(["surcharge", "discount"]) }),
    ]),
    baseAmountMinor: z.int(), amountMinor: z.int(),
  })),
  subtotalMinor: z.int(), vatMinor: z.int(), totalMinor: z.int(),
});
export type InvoicePricing = z.infer<typeof invoicePricingSchema>;

export type InvoiceManualLine = AddInvoiceLineInput & {
  id: string;
  actorId: string;
  recordedAt: string;
  removed?: { actorId: string; recordedAt: string; reason: string };
};

export type DraftArrivalInvoice = {
  id: string;
  movementId: string;
  happenedAt: string;
  flightNumber: string;
  operatorName: string;
  currency: "BDT" | "USD";
  status: "draft" | "pending_pricing";
  tariffVersionId: string | null;
  bdtPerUsd: string | null;
  pricing: InvoicePricing | null;
  manualLines: (InvoiceManualLine & { amountMinor: number | null })[];
};
