type MovementFacts = {
  happenedAt: Date;
  route: "domestic" | "international";
  traffic: "passenger" | "cargo";
  passengers: number;
  cargoKg: number;
  mtowKg: number;
  priority: boolean;
  emergency: boolean;
};

export type MovementBillingFacts = MovementFacts &
  (
    | { direction: "arrival"; holdingMinutes: number }
    | { direction: "departure"; parkingStartedAt?: Date }
  );

export type TariffConditions = Partial<
  Pick<MovementFacts, "route" | "traffic" | "priority" | "emergency">
> & {
  direction?: MovementBillingFacts["direction"];
  overnight?: boolean;
};

type UnitBasis =
  | {
      basis:
        | "perPassenger"
        | "perCargoKg"
        | "per1000KgMtow"
        | "flat"
        | "perParkingNight";
    }
  | { basis: "perHour" | "perMinute"; time: "holding" | "parking" };

export type TariffSlab = {
  /** Cumulative quantity in the rule's basis. The last slab has no upper limit. */
  upTo: number | null;
  rateMinor: number;
};

type SlabSchedule = readonly [
  ...(TariffSlab & { upTo: number })[],
  TariffSlab & { upTo: null },
];

type RuleDetails = { chargeType: string; conditions?: TariffConditions };

type UnitRule = RuleDetails &
  UnitBasis &
  (
    | { rateMinor: number; slabs?: never }
    | { rateMinor?: never; slabs: SlabSchedule }
  );

type PercentageRule = RuleDetails & {
  basis: "percentage";
  effect: "surcharge" | "discount";
  rateBps: number;
};

export type TariffRule = UnitRule | PercentageRule;

export type PricingInput = {
  movement: MovementBillingFacts;
  airportTimeZone: string;
  rules: readonly TariffRule[];
  /** 1,500 basis points is 15 percent. */
  vatRateBps: number;
} & ({ currency: "BDT" } | { currency: "USD"; bdtPerUsd: string });

export type ChargeLine = {
  type: string;
  /** Units of the basis, or the rounded BDT subtotal in paisa for a percentage. */
  quantity: number;
  baseAmountMinor: number;
  amountMinor: number;
} & (
  | { basis: UnitBasis["basis"]; rate: { minorUnitsBdt: number } }
  | {
      basis: "percentage";
      rate: { basisPoints: number; effect: PercentageRule["effect"] };
    }
);

// Quantities stay exact through multiplication and rounding, even for partial hours.
type Quantity = { numerator: bigint; denominator: bigint };

function decimalQuantity(value: string): Quantity {
  const [coefficient = "", exponent = "0"] = value.split(/e/i);
  const [whole = "", fraction = ""] = coefficient.split(".");
  const digits = BigInt(whole + fraction);
  const decimalPlaces = fraction.length - Number(exponent);
  if (decimalPlaces < 0) {
    return {
      numerator: digits * 10n ** BigInt(-decimalPlaces),
      denominator: 1n,
    };
  }
  return { numerator: digits, denominator: 10n ** BigInt(decimalPlaces) };
}

function localDay(formatter: Intl.DateTimeFormat, date: Date): number {
  const parts = formatter.formatToParts(date);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const day = Number(parts.find((part) => part.type === "day")?.value);
  return new Date(0).setUTCFullYear(year, month - 1, day) / 86_400_000;
}

function parkingFacts(
  movement: MovementBillingFacts,
  formatter: Intl.DateTimeFormat,
) {
  if (
    movement.direction !== "departure" ||
    movement.parkingStartedAt === undefined
  ) {
    return { elapsedMs: 0n, nights: 0 };
  }
  const start = movement.parkingStartedAt.getTime();
  const end = movement.happenedAt.getTime();
  if (start > end) {
    throw new RangeError("parkingStartedAt must be at or before happenedAt");
  }
  return {
    elapsedMs: BigInt(end) - BigInt(start),
    nights: Math.max(
      0,
      localDay(formatter, movement.happenedAt) -
        localDay(formatter, movement.parkingStartedAt),
    ),
  };
}

function unitQuantity(
  rule: UnitRule,
  movement: MovementBillingFacts,
  parking: ReturnType<typeof parkingFacts>,
): Quantity {
  switch (rule.basis) {
    case "perPassenger":
      return { numerator: BigInt(movement.passengers), denominator: 1n };
    case "perCargoKg":
      return decimalQuantity(String(movement.cargoKg));
    case "per1000KgMtow": {
      const kg = decimalQuantity(String(movement.mtowKg));
      return { numerator: kg.numerator, denominator: kg.denominator * 1000n };
    }
    case "perHour":
    case "perMinute": {
      const minutes =
        rule.time === "parking"
          ? { numerator: parking.elapsedMs, denominator: 60_000n }
          : decimalQuantity(
              String(
                movement.direction === "arrival" ? movement.holdingMinutes : 0,
              ),
            );
      return {
        numerator: minutes.numerator,
        denominator:
          minutes.denominator * (rule.basis === "perHour" ? 60n : 1n),
      };
    }
    case "perParkingNight":
      return { numerator: BigInt(parking.nights), denominator: 1n };
    case "flat":
      return { numerator: 1n, denominator: 1n };
  }
}

function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  const magnitude = numerator < 0n ? -numerator : numerator;
  const rounded = (2n * magnitude + denominator) / (2n * denominator);
  return numerator < 0n ? -rounded : rounded;
}

function percentageOf(amount: bigint, basisPoints: number): bigint {
  return roundHalfUp(amount * BigInt(basisPoints), 10_000n);
}

function exchangeRate(bdtPerUsd: string): Quantity {
  if (typeof bdtPerUsd !== "string" || !/^\d+(\.\d+)?$/.test(bdtPerUsd)) {
    throw new RangeError(
      "Exchange rate must be a positive decimal BDT per USD",
    );
  }
  const rate = decimalQuantity(bdtPerUsd);
  if (rate.numerator === 0n) {
    throw new RangeError(
      "Exchange rate must be a positive decimal BDT per USD",
    );
  }
  return rate;
}

function safeMinorUnits(amount: bigint): number {
  const value = Number(amount);
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(
      "Price exceeds the safe integer range for minor units",
    );
  }
  return value;
}

function lessThan(left: Quantity, right: Quantity): boolean {
  return (
    left.numerator * right.denominator < right.numerator * left.denominator
  );
}

function ratedQuantities(rule: UnitRule, quantity: Quantity) {
  if (rule.slabs === undefined)
    return [{ quantity, rateMinor: rule.rateMinor }];

  const rated: { quantity: Quantity; rateMinor: number }[] = [];
  let lower: Quantity = { numerator: 0n, denominator: 1n };
  for (const [index, slab] of rule.slabs.entries()) {
    const upper =
      slab.upTo === null ? undefined : decimalQuantity(String(slab.upTo));
    const isLast = index === rule.slabs.length - 1;
    if (
      (upper === undefined) !== isLast ||
      (upper !== undefined && !lessThan(lower, upper))
    ) {
      throw new RangeError(
        "Tariff slab limits must increase and end with an open slab",
      );
    }
    if (lessThan(lower, quantity)) {
      const end =
        upper !== undefined && lessThan(upper, quantity) ? upper : quantity;
      rated.push({
        quantity: {
          numerator:
            end.numerator * lower.denominator -
            lower.numerator * end.denominator,
          denominator: end.denominator * lower.denominator,
        },
        rateMinor: slab.rateMinor,
      });
    }
    if (upper !== undefined) lower = upper;
  }
  return rated;
}

function isValidDate(value: unknown): boolean {
  return value instanceof Date && Number.isFinite(value.getTime());
}

function validateMovement(movement: MovementBillingFacts): void {
  if (!isValidDate(movement.happenedAt)) {
    throw new RangeError("happenedAt must be a valid date");
  }
  if (
    "parkingStartedAt" in movement &&
    movement.parkingStartedAt !== undefined &&
    !isValidDate(movement.parkingStartedAt)
  ) {
    throw new RangeError("parkingStartedAt must be a valid date");
  }
  if (!Number.isInteger(movement.passengers) || movement.passengers < 0) {
    throw new RangeError("passengers must be a non-negative integer");
  }
  const quantities = {
    cargoKg: movement.cargoKg,
    mtowKg: movement.mtowKg,
    ...(movement.direction === "arrival"
      ? { holdingMinutes: movement.holdingMinutes }
      : {}),
  };
  for (const [field, value] of Object.entries(quantities)) {
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError(`${field} must be a non-negative finite number`);
    }
  }
}

function validateMinorRate(rateMinor: number, field: string): void {
  if (!Number.isSafeInteger(rateMinor) || rateMinor < 0) {
    throw new RangeError(`${field} must be a non-negative safe integer`);
  }
}

function validateRules(rules: readonly TariffRule[]): void {
  for (const [index, rule] of rules.entries()) {
    const field = `rules[${index}]`;
    if (rule.basis === "percentage") {
      if (!Number.isInteger(rule.rateBps) || rule.rateBps < 0) {
        throw new RangeError(`${field}.rateBps must be a non-negative integer`);
      }
      if (rule.effect === "discount" && rule.rateBps > 10_000) {
        throw new RangeError(
          `${field}.rateBps must be at most 10,000 for a discount`,
        );
      }
    } else if (rule.slabs === undefined) {
      validateMinorRate(rule.rateMinor, `${field}.rateMinor`);
    } else {
      for (const [slabIndex, slab] of rule.slabs.entries()) {
        const slabField = `${field}.slabs[${slabIndex}]`;
        if (
          slab.upTo !== null &&
          (!Number.isFinite(slab.upTo) || slab.upTo <= 0)
        ) {
          throw new RangeError(
            `${slabField}.upTo must be a positive finite number`,
          );
        }
        validateMinorRate(slab.rateMinor, `${slabField}.rateMinor`);
      }
    }
  }
}

function airportDateFormatter(timeZone: string): Intl.DateTimeFormat {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      calendar: "iso8601",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    });
  } catch (error) {
    if (error instanceof RangeError) {
      throw new RangeError("airportTimeZone must be a valid time zone", {
        cause: error,
      });
    }
    throw error;
  }
}

export function priceMovement(input: PricingInput) {
  validateMovement(input.movement);
  validateRules(input.rules);
  if (
    !Number.isInteger(input.vatRateBps) ||
    input.vatRateBps < 0 ||
    input.vatRateBps > 10_000
  ) {
    throw new RangeError("vatRateBps must be an integer from 0 to 10,000");
  }
  const formatter = airportDateFormatter(input.airportTimeZone);
  const rate =
    input.currency === "USD" ? exchangeRate(input.bdtPerUsd) : undefined;
  const toBillingCurrency = (amount: bigint) =>
    rate === undefined
      ? amount
      : roundHalfUp(amount * rate.denominator, rate.numerator);
  const lineAmounts = (amount: bigint) => ({
    baseAmountMinor: safeMinorUnits(amount),
    amountMinor: safeMinorUnits(toBillingCurrency(amount)),
  });
  const parking = parkingFacts(input.movement, formatter);
  const facts = { ...input.movement, overnight: parking.nights > 0 };
  const matchingRules = input.rules.filter((rule) =>
    Object.entries(rule.conditions ?? {}).every(
      ([key, value]) =>
        value === undefined || facts[key as keyof TariffConditions] === value,
    ),
  );

  const lines = matchingRules.flatMap<ChargeLine>((rule) => {
    if (rule.basis === "percentage") return [];
    const quantity = unitQuantity(rule, input.movement, parking);
    if (quantity.numerator === 0n) return [];
    return ratedQuantities(rule, quantity).map(({ quantity, rateMinor }) => {
      const amount = roundHalfUp(
        quantity.numerator * BigInt(rateMinor),
        quantity.denominator,
      );
      return {
        type: rule.chargeType,
        basis: rule.basis,
        quantity: Number(quantity.numerator) / Number(quantity.denominator),
        rate: { minorUnitsBdt: rateMinor },
        ...lineAmounts(amount),
      };
    });
  });

  // Each adjustment uses the original rounded BDT charges, so adjustments do not compound.
  const unitSubtotal = lines.reduce(
    (sum, line) => sum + BigInt(line.baseAmountMinor),
    0n,
  );
  let baseSubtotal = unitSubtotal;
  for (const rule of matchingRules) {
    if (rule.basis !== "percentage" || unitSubtotal === 0n) continue;
    const signedRate =
      rule.effect === "discount" ? -rule.rateBps : rule.rateBps;
    const amount = percentageOf(unitSubtotal, signedRate);
    baseSubtotal += amount;
    lines.push({
      type: rule.chargeType,
      basis: rule.basis,
      quantity: safeMinorUnits(unitSubtotal),
      rate: { basisPoints: rule.rateBps, effect: rule.effect },
      ...lineAmounts(amount),
    });
  }

  const subtotal = lines.reduce(
    (sum, line) => sum + BigInt(line.amountMinor),
    0n,
  );
  if (baseSubtotal < 0n || subtotal < 0n) {
    throw new RangeError(
      "subtotalMinor must be non-negative after percentage adjustments",
    );
  }
  const vat = toBillingCurrency(percentageOf(baseSubtotal, input.vatRateBps));
  return {
    currency: input.currency,
    lines,
    subtotalMinor: safeMinorUnits(subtotal),
    vatMinor: safeMinorUnits(vat),
    totalMinor: safeMinorUnits(subtotal + vat),
  };
}
