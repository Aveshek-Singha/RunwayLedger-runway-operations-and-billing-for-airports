import { describe, expect, it } from "vitest";
import {
  priceMovement,
  type PricingInput,
  type TariffRule,
} from "./pricing-engine";

const arrival = {
  direction: "arrival",
  happenedAt: new Date("2026-12-10T16:00:00Z"),
  route: "domestic",
  traffic: "passenger",
  passengers: 10,
  cargoKg: 100,
  mtowKg: 1000,
  holdingMinutes: 30,
  priority: false,
  emergency: false,
} satisfies PricingInput["movement"];

const flat = {
  chargeType: "Service",
  basis: "flat",
  rateMinor: 100_000,
} satisfies TariffRule;
const input = {
  movement: arrival,
  airportTimeZone: "Asia/Dhaka",
  rules: [flat],
  currency: "BDT",
  vatRateBps: 1500,
} satisfies PricingInput;

function expectRangeError(facts: PricingInput, field: string) {
  const price = () => priceMovement(facts);
  expect(price).toThrow(RangeError);
  expect(price).toThrow(field);
}

describe("priceMovement input validation", () => {
  it.each(
    [
      { field: "passengers", values: [-10, 1.5, NaN, Infinity, -Infinity] },
      { field: "cargoKg", values: [-1, NaN, Infinity, -Infinity] },
      { field: "mtowKg", values: [-1, NaN, Infinity, -Infinity] },
      { field: "holdingMinutes", values: [-30, NaN, Infinity, -Infinity] },
    ].flatMap(({ field, values }) => values.map((value) => ({ field, value }))),
  )(
    "rejects $field = $value even without a rule that uses it",
    ({ field, value }) =>
      expectRangeError(
        { ...input, movement: { ...arrival, [field]: value } },
        field,
      ),
  );

  it.each([
    {
      field: "happenedAt",
      movement: { ...arrival, happenedAt: new Date(NaN) },
    },
    {
      field: "parkingStartedAt",
      movement: {
        ...arrival,
        direction: "departure",
        parkingStartedAt: new Date(NaN),
      },
    },
  ] satisfies { field: string; movement: PricingInput["movement"] }[])(
    "rejects an invalid $field",
    ({ field, movement }) => expectRangeError({ ...input, movement }, field),
  );

  const invalidMinorRates = [
    -1,
    0.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ];

  it.each(invalidMinorRates)(
    "rejects a Tariff rateMinor of %s on an unmatched rule",
    (rateMinor) => {
      const rule: TariffRule = {
        ...flat,
        rateMinor,
        conditions: { direction: "departure" },
      };
      expectRangeError({ ...input, rules: [rule] }, "rules[0].rateMinor");
    },
  );

  it.each(invalidMinorRates)(
    "rejects a slab rateMinor of %s in an unused tier",
    (rateMinor) => {
      const rule: TariffRule = {
        chargeType: "Passenger",
        basis: "perPassenger",
        slabs: [
          { upTo: 25, rateMinor: 200 },
          { upTo: null, rateMinor },
        ],
      };
      expectRangeError(
        { ...input, rules: [rule] },
        "rules[0].slabs[1].rateMinor",
      );
    },
  );

  it.each([0, -1, NaN, Infinity, -Infinity])(
    "rejects a slab upTo of %s",
    (upTo) => {
      const rule: TariffRule = {
        chargeType: "Passenger",
        basis: "perPassenger",
        slabs: [
          { upTo, rateMinor: 200 },
          { upTo: null, rateMinor: 100 },
        ],
      };
      expectRangeError({ ...input, rules: [rule] }, "rules[0].slabs[0].upTo");
    },
  );

  it.each([-1, 0.5, NaN, Infinity])(
    "rejects a percentage rateBps of %s",
    (rateBps) => {
      const rule: TariffRule = {
        chargeType: "Priority",
        basis: "percentage",
        effect: "surcharge",
        rateBps,
      };
      expectRangeError({ ...input, rules: [flat, rule] }, "rules[1].rateBps");
    },
  );

  const discount = {
    chargeType: "Discount",
    basis: "percentage",
    effect: "discount",
    rateBps: 6000,
  } satisfies TariffRule;

  it("rejects a single 150% discount", () => {
    expectRangeError(
      { ...input, rules: [flat, { ...discount, rateBps: 15_000 }] },
      "rules[1].rateBps",
    );
  });

  it.each([-1500, 0.5, 10_001, NaN, Infinity])(
    "rejects a VAT rate of %s",
    (vatRateBps) => {
      expectRangeError({ ...input, vatRateBps }, "vatRateBps");
    },
  );

  it("rejects a negative subtotal from two individually valid 60% discounts", () => {
    expectRangeError(
      { ...input, rules: [flat, discount, discount] },
      "subtotalMinor",
    );
  });

  it("rejects a negative USD subtotal caused by per-line conversion", () => {
    // Each 149-paisa line rounds to one cent, while the full 298-paisa discount rounds to three cents.
    const charge = { ...flat, rateMinor: 149 };
    expectRangeError(
      {
        ...input,
        currency: "USD",
        bdtPerUsd: "100",
        rules: [charge, charge, { ...discount, rateBps: 10_000 }],
      },
      "subtotalMinor",
    );
  });

  it.each([
    arrival,
    {
      ...arrival,
      direction: "departure",
      parkingStartedAt: new Date("2026-12-10T15:00:00Z"),
    },
  ] satisfies PricingInput["movement"][])(
    "rejects an unknown airportTimeZone for an $direction",
    (movement) => {
      expectRangeError(
        { ...input, movement, airportTimeZone: "Unknown/Airport" },
        "airportTimeZone",
      );
    },
  );
});
