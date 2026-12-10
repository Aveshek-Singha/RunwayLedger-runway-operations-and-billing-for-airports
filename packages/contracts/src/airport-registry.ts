import { z } from "zod";

export const includeRetiredRegistryRecordsSchema = z.enum(["true", "false"]).default("false")
  .transform((value) => value === "true");

export const standInputSchema = z.strictObject({
  designator: z.string().trim().toUpperCase()
    .regex(/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/, "Enter a stand designator such as A01").max(16),
});

export type StandInput = z.infer<typeof standInputSchema>;
export type Stand = StandInput & { id: string; retiredAt: string | null };

export const OPERATOR_TYPES = ["domestic", "international"] as const;
export const BILLING_CURRENCIES = ["BDT", "USD"] as const;
export type OperatorType = (typeof OPERATOR_TYPES)[number];
export type BillingCurrency = (typeof BILLING_CURRENCIES)[number];

export const defaultBillingCurrency: Record<OperatorType, BillingCurrency> = {
  domestic: "BDT",
  international: "USD",
};

export const operatorInputSchema = z.strictObject({
  name: z.string().trim().min(1, "Operator name is required").max(120),
  icaoCode: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "ICAO code must be 3 letters"),
  iataCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2}$/, "IATA code must be 2 letters or digits").nullish(),
  billingContact: z.string().trim().min(1, "Billing contact is required").max(240),
  type: z.enum(OPERATOR_TYPES),
  billingCurrency: z.enum(BILLING_CURRENCIES).nullish(),
});

export const changeOperatorSchema = operatorInputSchema.partial()
  .refine((input) => Object.keys(input).length > 0, "Enter at least one field to change");
export type OperatorInput = z.infer<typeof operatorInputSchema>;
export type ChangeOperatorInput = z.infer<typeof changeOperatorSchema>;
export type Operator = Omit<OperatorInput, "iataCode" | "billingCurrency"> & {
  id: string;
  iataCode: string | null;
  billingCurrency: BillingCurrency;
  retiredAt: string | null;
};

export const aircraftInputSchema = z.strictObject({
  registration: z.string().trim().toUpperCase()
    .regex(/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/, "Enter an aircraft registration such as S2-ABC").max(20),
  aircraftTypeId: z.uuid(),
  operatorId: z.uuid(),
});

export const changeAircraftSchema = aircraftInputSchema.partial()
  .refine((input) => Object.keys(input).length > 0, "Enter at least one field to change");
export type AircraftInput = z.infer<typeof aircraftInputSchema>;
export type ChangeAircraftInput = z.infer<typeof changeAircraftSchema>;
export type Aircraft = AircraftInput & { id: string; retiredAt: string | null };
