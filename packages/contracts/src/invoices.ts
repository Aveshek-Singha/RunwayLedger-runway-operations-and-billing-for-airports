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

export const invoiceListQuerySchema = z.strictObject({
  status: z.enum(["pending_pricing", "draft", "issued"]).optional(),
  operatorId: z.uuid().optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
}).refine(({ from, to }) => !from || !to || from <= to, {
  message: "End date must be on or after start date.", path: ["to"],
});
export type InvoiceListQuery = z.infer<typeof invoiceListQuerySchema>;

/** An Invoice list entry for one Movement. Both Arrivals and Departures are billed. */
export type DraftInvoice = {
  id: string;
  movementId: string;
  happenedAt: string;
  mtowKg: number;
  flightNumber: string;
  operatorId: string;
  operatorName: string;
  /** Which way the Movement went, so Finance is not told an Arrival was a Departure. */
  direction: "arrival" | "departure";
  currency: "BDT" | "USD";
  status: "draft" | "pending_pricing" | "issued";
  tariffVersionId: string | null;
  bdtPerUsd: string | null;
  exchangeRateEffectiveDate: string | null;
  invoiceNumber: number | null;
  issuedAt: string | null;
  pricing: InvoicePricing | null;
  manualLines: (InvoiceManualLine & { amountMinor: number | null })[];
};
