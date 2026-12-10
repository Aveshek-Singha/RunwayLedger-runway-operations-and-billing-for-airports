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

type SlabSchedule = readonly [...TariffSlab[], TariffSlab & { upTo: null }];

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
  vatRateBps: number;
} & ({ currency: "BDT" } | { currency: "USD"; bdtPerUsd: string });

export type ChargeLine = {
  type: string;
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

function parkingFacts(movement: MovementBillingFacts, timeZone: string) {
  if (
    movement.direction !== "departure" ||
    movement.parkingStartedAt === undefined
  ) {
    return { elapsedMs: 0n, nights: 0 };
  }
  const start = movement.parkingStartedAt.getTime();
  const end = movement.happenedAt.getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) {
    throw new RangeError("Parking must start at or before the departure time");
  }
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    calendar: "iso8601",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  });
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
    case "per1000KgMtow":
      return { numerator: BigInt(movement.mtowKg), denominator: 1000n };
    case "perHour":
    case "perMinute": {
      const holdingMs =
        movement.direction === "arrival"
          ? BigInt(movement.holdingMinutes) * 60_000n
          : 0n;
      return {
        numerator: rule.time === "parking" ? parking.elapsedMs : holdingMs,
        denominator: rule.basis === "perHour" ? 3_600_000n : 60_000n,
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

function ratedQuantities(rule: UnitRule, quantity: Quantity) {
  if (rule.slabs === undefined)
    return [{ quantity, rateMinor: rule.rateMinor }];

  const rated: { quantity: Quantity; rateMinor: number }[] = [];
  let lower: Quantity = { numerator: 0n, denominator: 1n };
  for (const slab of rule.slabs) {
    const upper =
      slab.upTo === null ? quantity : decimalQuantity(String(slab.upTo));
    const reachedQuantity =
      upper.numerator * quantity.denominator >=
      quantity.numerator * upper.denominator;
    const end = reachedQuantity ? quantity : upper;
    const numerator =
      end.numerator * lower.denominator - lower.numerator * end.denominator;
    if (numerator <= 0n)
      throw new RangeError("Tariff slab limits must increase");
    rated.push({
      quantity: { numerator, denominator: end.denominator * lower.denominator },
      rateMinor: slab.rateMinor,
    });
    if (reachedQuantity) break;
    lower = upper;
  }
  return rated;
}

export function priceMovement(input: PricingInput) {
  const rate =
    input.currency === "USD" ? exchangeRate(input.bdtPerUsd) : undefined;
  const toBillingCurrency = (amount: bigint) =>
    rate === undefined
      ? amount
      : roundHalfUp(amount * rate.denominator, rate.numerator);
  const parking = parkingFacts(input.movement, input.airportTimeZone);
  const facts = { ...input.movement, overnight: parking.nights > 0 };
  const matchingRules = input.rules.filter((rule) =>
    Object.entries(rule.conditions ?? {}).every(
      ([key, value]) =>
        value === undefined || facts[key as keyof TariffConditions] === value,
    ),
  );

  let unitSubtotal = 0n;
  const lines = matchingRules.flatMap<ChargeLine>((rule) => {
    if (rule.basis === "percentage") return [];
    const quantity = unitQuantity(rule, input.movement, parking);
    if (quantity.numerator === 0n) return [];
    return ratedQuantities(rule, quantity).map(({ quantity, rateMinor }) => {
      const amount = roundHalfUp(
        quantity.numerator * BigInt(rateMinor),
        quantity.denominator,
      );
      unitSubtotal += amount;
      return {
        type: rule.chargeType,
        basis: rule.basis,
        quantity: Number(quantity.numerator) / Number(quantity.denominator),
        rate: { minorUnitsBdt: rateMinor },
        baseAmountMinor: safeMinorUnits(amount),
        amountMinor: safeMinorUnits(toBillingCurrency(amount)),
      };
    });
  });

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
      baseAmountMinor: safeMinorUnits(amount),
      amountMinor: safeMinorUnits(toBillingCurrency(amount)),
    });
  }

  const subtotal = lines.reduce(
    (sum, line) => sum + BigInt(line.amountMinor),
    0n,
  );
  const vat = toBillingCurrency(percentageOf(baseSubtotal, input.vatRateBps));
  return {
    currency: input.currency,
    lines,
    subtotalMinor: safeMinorUnits(subtotal),
    vatMinor: safeMinorUnits(vat),
    totalMinor: safeMinorUnits(subtotal + vat),
  };
}
