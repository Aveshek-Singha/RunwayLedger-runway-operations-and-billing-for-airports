import { describe, expect, it } from "vitest";
import {
  priceMovement,
  type PricingInput,
  type TariffRule,
} from "./pricing-engine";

const arrival: PricingInput["movement"] = {
  direction: "arrival",
  happenedAt: new Date("2026-12-10T16:00:00Z"),
  route: "domestic",
  traffic: "passenger",
  passengers: 3,
  cargoKg: 12.5,
  mtowKg: 1250,
  holdingMinutes: 75,
  priority: false,
  emergency: false,
};

const bdt = {
  movement: arrival,
  airportTimeZone: "Asia/Dhaka",
  currency: "BDT",
  vatRateBps: 0,
} satisfies Omit<PricingInput, "rules">;

const landing = {
  chargeType: "Landing",
  basis: "per1000KgMtow",
  conditions: { direction: "arrival" },
} as const;

describe("priceMovement", () => {
  it.each<{
    rule: TariffRule & { rateMinor: number };
    quantity: number;
    amount: number;
  }>([
    {
      rule: { chargeType: "Passenger", basis: "perPassenger", rateMinor: 125 },
      quantity: 3,
      amount: 375,
    },
    // 12.5 × 25 = 312.5 paisa.
    {
      rule: { chargeType: "Cargo", basis: "perCargoKg", rateMinor: 25 },
      quantity: 12.5,
      amount: 313,
    },
    // 1.25 × 350 = 437.5 paisa.
    {
      rule: { ...landing, rateMinor: 350 },
      quantity: 1.25,
      amount: 438,
    },
    // 75 minutes is 1.25 hours at 250 paisa per hour.
    {
      rule: {
        chargeType: "Holding",
        basis: "perHour",
        time: "holding",
        rateMinor: 250,
      },
      quantity: 1.25,
      amount: 313,
    },
    {
      rule: {
        chargeType: "Holding",
        basis: "perMinute",
        time: "holding",
        rateMinor: 7,
      },
      quantity: 75,
      amount: 525,
    },
    {
      rule: { chargeType: "Service", basis: "flat", rateMinor: 111 },
      quantity: 1,
      amount: 111,
    },
  ])("prices $rule.basis in paisa", ({ rule, quantity, amount }) => {
    const priced = priceMovement({ ...bdt, rules: [rule] });

    expect(priced).toEqual({
      currency: "BDT",
      lines: [
        {
          type: rule.chargeType,
          basis: rule.basis,
          quantity,
          rate: { minorUnitsBdt: rule.rateMinor },
          baseAmountMinor: amount,
          amountMinor: amount,
        },
      ],
      subtotalMinor: amount,
      vatMinor: 0,
      totalMinor: amount,
    });
  });

  it.each<{
    conditions: NonNullable<TariffRule["conditions"]>;
    amounts: number[];
  }>([
    { conditions: { direction: "arrival" }, amounts: [120] },
    { conditions: { direction: "departure" }, amounts: [] },
    { conditions: { route: "domestic" }, amounts: [120] },
    { conditions: { route: "international" }, amounts: [] },
    { conditions: { traffic: "passenger" }, amounts: [120] },
    { conditions: { traffic: "cargo" }, amounts: [] },
    { conditions: { priority: true }, amounts: [120] },
    { conditions: { priority: false }, amounts: [] },
    { conditions: { emergency: false }, amounts: [120] },
    { conditions: { emergency: true }, amounts: [] },
    { conditions: { route: "domestic", priority: true }, amounts: [120] },
    { conditions: { route: "domestic", emergency: true }, amounts: [] },
  ])(
    "applies all configured conditions $conditions",
    ({ conditions, amounts }) => {
      const result = priceMovement({
        ...bdt,
        movement: { ...arrival, priority: true },
        rules: [
          { chargeType: "Runway", basis: "flat", rateMinor: 120, conditions },
        ],
      });

      expect(result.lines.map((line) => line.amountMinor)).toEqual(amounts);
    },
  );

  it.each([
    { conditions: { direction: "departure" }, amount: 120 },
    { conditions: { route: "international" }, amount: 120 },
    { conditions: { traffic: "cargo" }, amount: 120 },
    { conditions: { emergency: true }, amount: 120 },
  ] satisfies {
    conditions: NonNullable<TariffRule["conditions"]>;
    amount: number;
  }[])(
    "charges an international cargo departure matching $conditions",
    ({ conditions, amount }) => {
      const result = priceMovement({
        ...bdt,
        movement: {
          ...arrival,
          direction: "departure",
          route: "international",
          traffic: "cargo",
          emergency: true,
        },
        rules: [
          { ...landing, rateMinor: 350 },
          {
            chargeType: "Departure",
            basis: "flat",
            rateMinor: 120,
            conditions,
          },
        ],
      });
      expect(result.lines.map((line) => [line.type, line.amountMinor])).toEqual(
        [["Departure", amount]],
      );
    },
  );

  it.each([
    { mtowKg: 999, lines: [[0.999, 1000, 999]], subtotal: 999 },
    { mtowKg: 1000, lines: [[1, 1000, 1000]], subtotal: 1000 },
    // 1 kg into the second slab adds half a paisa, rounded to one.
    {
      mtowKg: 1001,
      lines: [
        [1, 1000, 1000],
        [0.001, 500, 1],
      ],
      subtotal: 1001,
    },
    {
      mtowKg: 2000,
      lines: [
        [1, 1000, 1000],
        [1, 500, 500],
      ],
      subtotal: 1500,
    },
    // The final 500 kg adds half the third slab's 300-paisa rate.
    {
      mtowKg: 2500,
      lines: [
        [1, 1000, 1000],
        [1, 500, 500],
        [0.5, 300, 150],
      ],
      subtotal: 1650,
    },
  ])(
    "prices each MTOW slab separately at $mtowKg kg",
    ({ mtowKg, lines, subtotal }) => {
      const result = priceMovement({
        ...bdt,
        movement: { ...arrival, mtowKg },
        rules: [
          {
            ...landing,
            slabs: [
              { upTo: 1, rateMinor: 1000 },
              { upTo: 2, rateMinor: 500 },
              { upTo: null, rateMinor: 300 },
            ],
          },
        ],
      });

      expect(result.lines).toEqual(
        lines.map(([quantity, rate, amount]) => ({
          type: "Landing",
          basis: "per1000KgMtow",
          quantity,
          rate: { minorUnitsBdt: rate },
          baseAmountMinor: amount,
          amountMinor: amount,
        })),
      );
      expect(result.subtotalMinor).toBe(subtotal);
    },
  );

  it.each([
    {
      name: "half a holding minute",
      facts: { holdingMinutes: 0.5 },
      rule: {
        chargeType: "Holding",
        basis: "perMinute",
        time: "holding",
        rateMinor: 7,
      },
      amount: 4,
    },
    {
      name: "fractional MTOW",
      facts: { mtowKg: 1250.5 },
      rule: { ...landing, rateMinor: 1000 },
      amount: 1251,
    },
    {
      name: "cargo at a half-paisa decimal boundary",
      facts: { cargoKg: 1.005 },
      rule: { chargeType: "Cargo", basis: "perCargoKg", rateMinor: 100 },
      amount: 101,
    },
  ] satisfies {
    name: string;
    facts: Partial<typeof arrival>;
    rule: TariffRule;
    amount: number;
  }[])(
    "rounds $name without truncating the quantity",
    ({ facts, rule, amount }) => {
      const result = priceMovement({
        ...bdt,
        movement: { ...arrival, ...facts },
        rules: [rule],
      });
      expect(result.lines.map((line) => line.amountMinor)).toEqual([amount]);
    },
  );

  it("rejects unordered slab limits even when the Movement fits in the first slab", () => {
    expect(() =>
      priceMovement({
        ...bdt,
        rules: [
          {
            ...landing,
            slabs: [
              { upTo: 2, rateMinor: 1000 },
              { upTo: 1, rateMinor: 500 },
              { upTo: null, rateMinor: 300 },
            ],
          },
        ],
      }),
    ).toThrow(/slab limits/);
  });

  it.each([
    {
      name: "Dhaka before local midnight",
      zone: "Asia/Dhaka",
      start: "2026-12-10T17:00:00Z",
      end: "2026-12-10T17:59:00Z",
      amounts: [118, 50],
    },
    // 30 seconds at 120 paisa an hour, one local midnight, and the overnight flat charge.
    {
      name: "Dhaka ending at local midnight",
      zone: "Asia/Dhaka",
      start: "2026-12-10T17:59:30Z",
      end: "2026-12-10T18:00:00Z",
      amounts: [1, 300, 40],
    },
    {
      name: "Dhaka crossing UTC midnight only",
      zone: "Asia/Dhaka",
      start: "2026-12-10T23:30:00Z",
      end: "2026-12-11T00:30:00Z",
      amounts: [120, 50],
    },
    // 25 actual hours and two local nights.
    {
      name: "Dhaka across two local midnights",
      zone: "Asia/Dhaka",
      start: "2026-12-10T17:30:00Z",
      end: "2026-12-11T18:30:00Z",
      amounts: [3000, 600, 40],
    },
    // 23:30 EST to 03:30 EDT is three elapsed hours and one local night.
    {
      name: "New York spring-forward",
      zone: "America/New_York",
      start: "2026-03-08T04:30:00Z",
      end: "2026-03-08T07:30:00Z",
      amounts: [360, 300, 40],
    },
    // 01:30 occurs twice on the same date, one elapsed hour apart.
    {
      name: "New York fall-back",
      zone: "America/New_York",
      start: "2026-11-01T05:30:00Z",
      end: "2026-11-01T06:30:00Z",
      amounts: [120, 50],
    },
    {
      name: "unpaired departure",
      zone: "Asia/Dhaka",
      start: undefined,
      end: "2026-12-10T18:00:00Z",
      amounts: [50],
    },
  ])("prices parking for $name", ({ zone, start, end, amounts }) => {
    const result = priceMovement({
      ...bdt,
      airportTimeZone: zone,
      movement: {
        ...arrival,
        direction: "departure",
        happenedAt: new Date(end),
        parkingStartedAt: start === undefined ? undefined : new Date(start),
      },
      rules: [
        {
          chargeType: "Stand",
          basis: "perHour",
          time: "parking",
          rateMinor: 120,
        },
        {
          chargeType: "Overnight parking",
          basis: "perParkingNight",
          rateMinor: 300,
        },
        {
          chargeType: "Overnight departure",
          basis: "flat",
          rateMinor: 40,
          conditions: { direction: "departure", overnight: true },
        },
        {
          chargeType: "Day departure",
          basis: "flat",
          rateMinor: 50,
          conditions: { direction: "departure", overnight: false },
        },
      ],
    });

    expect(result.lines.map((line) => line.amountMinor)).toEqual(amounts);
  });

  it.each([
    {
      name: "surcharge at half a paisa",
      base: 105,
      effect: "surcharge",
      expected: 11,
      subtotal: 116,
    },
    {
      name: "discount at half a paisa",
      base: 105,
      effect: "discount",
      expected: -11,
      subtotal: 94,
    },
  ] as const)("rounds a $name", ({ base, effect, expected, subtotal }) => {
    const result = priceMovement({
      ...bdt,
      rules: [
        {
          chargeType: "Adjustment",
          basis: "percentage",
          effect,
          rateBps: 1000,
        },
        { chargeType: "Departure", basis: "flat", rateMinor: base },
      ],
    });

    expect(result.lines).toContainEqual({
      type: "Adjustment",
      basis: "percentage",
      quantity: base,
      rate: { basisPoints: 1000, effect },
      baseAmountMinor: expected,
      amountMinor: expected,
    });
    expect(result.subtotalMinor).toBe(subtotal);
  });

  it.each([
    { priority: true, adjustments: [75, -45], subtotal: 781 },
    { priority: false, adjustments: [-45], subtotal: 706 },
  ])(
    "prices each percentage on the same rounded BDT base (priority=$priority)",
    ({ priority, adjustments, subtotal }) => {
      const result = priceMovement({
        ...bdt,
        movement: { ...arrival, priority },
        rules: [
          { ...landing, rateMinor: 350 },
          {
            chargeType: "Holding",
            basis: "perHour",
            time: "holding",
            rateMinor: 250,
          },
          {
            chargeType: "Priority",
            basis: "percentage",
            effect: "surcharge",
            rateBps: 1000,
            conditions: { priority: true },
          },
          {
            chargeType: "Discount",
            basis: "percentage",
            effect: "discount",
            rateBps: 600,
          },
        ],
      });

      // The two unit charges round to 438 + 313 = 751. The adjustments are 75 and −45.
      expect(result.lines.map((line) => line.amountMinor)).toEqual([
        438,
        313,
        ...adjustments,
      ]);
      expect(result.subtotalMinor).toBe(subtotal);
    },
  );

  const flat = (rateMinor: number): TariffRule => ({
    chargeType: "Service",
    basis: "flat",
    rateMinor,
  });

  it.each<{
    name: string;
    billing: { currency: "BDT" } | { currency: "USD"; bdtPerUsd: string };
    rules: TariffRule[];
    vatRateBps: number;
    base: number[];
    amounts: number[];
    totals: [subtotal: number, vat: number, total: number];
  }>([
    // 438 paisa less the rounded 10% discount of 44, then 15% VAT (59.1 paisa).
    {
      name: "BDT VAT after discount",
      billing: { currency: "BDT" },
      rules: [
        flat(438),
        {
          chargeType: "Discount",
          basis: "percentage",
          effect: "discount",
          rateBps: 1000,
        },
      ],
      vatRateBps: 1500,
      base: [438, -44],
      amounts: [438, -44],
      totals: [394, 59, 453],
    },
    // 15% of 30 paisa is 4.5 paisa.
    {
      name: "half-up VAT",
      billing: { currency: "BDT" },
      rules: [flat(30)],
      vatRateBps: 1500,
      base: [30],
      amounts: [30],
      totals: [30, 5, 35],
    },
    // Each 313-paisa line is 2.5 cents, so two rounded lines total 6 cents.
    {
      name: "USD per-line half-up and rounded subtotal",
      billing: { currency: "USD", bdtPerUsd: "125.20" },
      rules: [flat(313), flat(313)],
      vatRateBps: 0,
      base: [313, 313],
      amounts: [3, 3],
      totals: [6, 0, 6],
    },
    // 62.5 paisa rounds to 63 paisa before conversion, enough for one cent.
    {
      name: "BDT rounding before USD conversion",
      billing: { currency: "USD", bdtPerUsd: "125.20" },
      rules: [{ ...landing, rateMinor: 50 }],
      vatRateBps: 0,
      base: [63],
      amounts: [1],
      totals: [1, 0, 1],
    },
    // A 50% discount is −313 paisa (−2.5 cents). VAT on 313 paisa is 63 paisa (1 cent).
    {
      name: "USD discount and VAT conversion",
      billing: { currency: "USD", bdtPerUsd: "125.20" },
      rules: [
        flat(626),
        {
          chargeType: "Discount",
          basis: "percentage",
          effect: "discount",
          rateBps: 5000,
        },
      ],
      vatRateBps: 2000,
      base: [626, -313],
      amounts: [5, -3],
      totals: [2, 1, 3],
    },
    // 20% VAT on 189 paisa rounds to 38 paisa, which converts to zero cents.
    {
      name: "USD VAT computed in BDT",
      billing: { currency: "USD", bdtPerUsd: "125.20" },
      rules: [flat(63), flat(63), flat(63)],
      vatRateBps: 2000,
      base: [63, 63, 63],
      amounts: [1, 1, 1],
      totals: [3, 0, 3],
    },
  ])(
    "prices $name",
    ({ billing, rules, vatRateBps, base, amounts, totals }) => {
      const result = priceMovement({ ...bdt, ...billing, rules, vatRateBps });
      expect(result.currency).toBe(billing.currency);
      expect(result.lines.map((line) => line.baseAmountMinor)).toEqual(base);
      expect(result.lines.map((line) => line.amountMinor)).toEqual(amounts);
      expect([
        result.subtotalMinor,
        result.vatMinor,
        result.totalMinor,
      ]).toEqual(totals);
    },
  );

  it.each(["0", "-125.20", "NaN", "125.20 BDT", "125.20\n"])(
    "rejects the invalid Exchange rate %s",
    (bdtPerUsd) => {
      expect(() =>
        priceMovement({
          ...bdt,
          currency: "USD",
          bdtPerUsd,
          rules: [flat(313)],
        }),
      ).toThrow(/Exchange rate/);
    },
  );
});
