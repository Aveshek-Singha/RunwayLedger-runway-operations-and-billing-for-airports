import { z } from "zod";

export const exchangeRateDateSchema = z.iso.date().refine((date) => date >= "0001-01-01", "Enter a calendar date");

export const addExchangeRateSchema = z.strictObject({
  effectiveDate: exchangeRateDateSchema,
  bdtPerUsd: z.string().trim()
    .regex(/^\d+(?:\.\d+)?$/, "Enter a positive decimal BDT per USD")
    .refine((rate) => /[1-9]/.test(rate), "Enter a positive decimal BDT per USD"),
});

export type AddExchangeRateInput = z.infer<typeof addExchangeRateSchema>;
export type ExchangeRate = AddExchangeRateInput & { id: string; recordedAt: string };
