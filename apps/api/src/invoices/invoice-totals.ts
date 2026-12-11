import { addInvoiceLineSchema, type InvoiceManualLine, type InvoicePricing } from "@runwayledger/contracts";
import { z } from "zod";
import type { Invoice } from "../generated/prisma/client";
import { priceMovement } from "../pricing/pricing-engine";

export const manualLinesSchema = z.array(addInvoiceLineSchema.extend({
  id: z.uuid(),
  actorId: z.string(),
  recordedAt: z.iso.datetime(),
  removed: z.object({ actorId: z.string(), recordedAt: z.iso.datetime(), reason: z.string() }).optional(),
}));

export function invoiceTotals(
  invoice: Invoice,
  tariffPrice: InvoicePricing,
  manualLines: InvoiceManualLine[],
  airportTimeZone: string,
  direction: "arrival" | "departure" = "arrival",
) {
  const active = manualLines.filter((line) => !line.removed);
  if (!active.length) {
    return { pricing: tariffPrice, manualLines: manualLines.map((line) => ({ ...line, amountMinor: null })) };
  }
  const baseSubtotal = total(tariffPrice.lines.map((line) => line.baseAmountMinor));
  // Apply VAT to the full BDT subtotal, and convert each manual line individually.
  const combined = priceMovement({
    movement: direction === "departure"
      ? {
          direction: "departure", happenedAt: invoice.happenedAt, route: "domestic", traffic: "passenger",
          passengers: 0, cargoKg: 0, mtowKg: invoice.mtowKg, priority: false, emergency: false,
        }
      : {
          direction: "arrival", happenedAt: invoice.happenedAt, route: "domestic", traffic: "passenger",
          passengers: 0, cargoKg: 0, mtowKg: invoice.mtowKg, priority: false, emergency: false, holdingMinutes: 0,
        },
    rules: [
      ...active.map((line) => ({ chargeType: line.description, basis: "flat" as const, rateMinor: line.rateMinor })),
      ...(baseSubtotal ? [{ chargeType: "Tariff subtotal", basis: "flat" as const, rateMinor: baseSubtotal }] : []),
    ],
    airportTimeZone,
    vatRateBps: invoice.vatRateBasisPoints,
    ...(invoice.bdtPerUsd ? { currency: "USD", bdtPerUsd: invoice.bdtPerUsd } : { currency: "BDT" }),
  });
  const amounts = new Map(active.map((line, index) => [line.id, combined.lines[index]?.amountMinor ?? 0]));
  const subtotalMinor = total([tariffPrice.subtotalMinor, ...amounts.values()]);
  return {
    pricing: {
      ...tariffPrice, subtotalMinor, vatMinor: combined.vatMinor,
      totalMinor: total([subtotalMinor, combined.vatMinor]),
    },
    manualLines: manualLines.map((line) => ({ ...line, amountMinor: amounts.get(line.id) ?? null })),
  };
}

function total(amounts: number[]): number {
  const result = Number(amounts.reduce((sum, amount) => sum + BigInt(amount), 0n));
  if (!Number.isSafeInteger(result)) throw new RangeError("Invoice total is out of range");
  return result;
}
