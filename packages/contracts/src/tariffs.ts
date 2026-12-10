import { z } from "zod";

export const tariffConditionsSchema = z.strictObject({
  direction: z.enum(["arrival", "departure"]).optional(),
  route: z.enum(["domestic", "international"]).optional(),
  traffic: z.enum(["passenger", "cargo"]).optional(),
  priority: z.boolean().optional(),
  emergency: z.boolean().optional(),
  overnight: z.boolean().optional(),
});

export const TARIFF_UNIT_BASES = ["flat", "perPassenger", "perCargoKg", "per1000KgMtow", "perParkingNight"] as const;
const minorRate = z.int().nonnegative();
const boundedSlab = z.strictObject({ upTo: z.number().positive(), rateMinor: minorRate });
const openSlab = z.strictObject({ upTo: z.null(), rateMinor: minorRate });
const slabs = z.array(z.union([boundedSlab, openSlab])).min(1).transform((items, context) => {
  const bounded = z.array(boundedSlab).safeParse(items.slice(0, -1));
  const last = openSlab.safeParse(items.at(-1));
  if (!bounded.success || !last.success ||
      bounded.data.some((slab, index) => index > 0 && slab.upTo <= bounded.data[index - 1]!.upTo)) {
    context.addIssue({ code: "custom", message: "Slab limits must increase and end with an open slab" });
    return z.NEVER;
  }
  return [...bounded.data, last.data] as const;
});

const details = {
  chargeType: z.string().trim().min(1).max(120),
  conditions: tariffConditionsSchema.optional(),
};
const unitBasis = { ...details, basis: z.enum(TARIFF_UNIT_BASES) };
const timeBasis = { ...details, basis: z.enum(["perHour", "perMinute"]), time: z.enum(["holding", "parking"]) };
const percentage = z.strictObject({
  ...details,
  basis: z.literal("percentage"),
  effect: z.enum(["surcharge", "discount"]),
  rateBps: z.int().nonnegative(),
}).refine((rule) => rule.effect !== "discount" || rule.rateBps <= 10000, {
  path: ["rateBps"], message: "A discount cannot exceed 100%",
});

export const tariffRuleSchema = z.union([
  z.strictObject({ ...unitBasis, rateMinor: minorRate }),
  z.strictObject({ ...unitBasis, slabs }),
  z.strictObject({ ...timeBasis, rateMinor: minorRate }),
  z.strictObject({ ...timeBasis, slabs }),
  percentage,
]);

export const tariffRulesSchema = z.array(tariffRuleSchema).min(1, "Add at least one Tariff rule");
export const createTariffVersionSchema = z.strictObject({
  effectiveFrom: z.iso.date().refine((day) => day >= "0001-01-01", "Enter a valid effective date"),
  approvedById: z.uuid(),
  rules: tariffRulesSchema,
});
export const changeTariffVersionSchema = createTariffVersionSchema.omit({ effectiveFrom: true });
export const tariffLookupInstantSchema = z.iso.datetime({ offset: true });

export type TariffRuleInput = z.infer<typeof tariffRuleSchema>;
export type CreateTariffVersionInput = z.infer<typeof createTariffVersionSchema>;
export type ChangeTariffVersionInput = z.infer<typeof changeTariffVersionSchema>;
export type TariffVersion = CreateTariffVersionInput & {
  id: string;
  effectiveTo: string | null;
  approvedByName: string;
  baseCurrency: "BDT";
  usedAt: string | null;
};
