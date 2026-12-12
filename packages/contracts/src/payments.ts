import { z } from "zod";

export const recordPaymentSchema = z.strictObject({
  amountMinor: z.int().positive(),
  method: z.string().trim().min(1).max(80),
  reference: z.string().trim().min(1).max(160),
  idempotencyKey: z.uuid(),
});
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;

export type RecordedPayment = Omit<RecordPaymentInput, "idempotencyKey"> & {
  id: string;
  invoiceId: string;
  currency: "BDT" | "USD";
  recordedAt: string;
};

export type BillingBalances = {
  invoices: { invoiceId: string; currency: RecordedPayment["currency"]; balanceMinor: number }[];
  operators: {
    operatorId: string;
    operatorName: string;
    currency: RecordedPayment["currency"];
    /** An integer string keeps totals across many Invoices exact. */
    balanceMinor: string;
  }[];
};
