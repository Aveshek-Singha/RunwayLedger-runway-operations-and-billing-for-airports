import { describe, expect, it } from "vitest";
import {
  priceMovement,
  type PricingInput,
  type TariffRule,
} from "./pricing-engine";

const minuteMs = 60_000;
const arrival = {
  direction: "arrival",
  happenedAt: new Date("2026-12-10T16:00:00Z"),
  route: "domestic",
  traffic: "passenger",
  passengers: 71,
  cargoKg: 20.5,
  mtowKg: 5500.5,
  holdingMinutes: 3.5,
  priority: true,
  emergency: false,
} satisfies PricingInput["movement"];

const departure = {
  ...arrival,
  direction: "departure",
  parkingStartedAt: new Date("2026-12-09T16:00:00Z"),
} satisfies PricingInput["movement"];

const parkingRules = [
  {
    chargeType: "Stand hourly",
    basis: "perHour",
    time: "parking",
    rateMinor: 2000,
  },
  {
    chargeType: "Stand minutes",
    basis: "perMinute",
    time: "parking",
    rateMinor: 50,
  },
  { chargeType: "Overnight Parking", basis: "perParkingNight", rateMinor: 300 },
] as const satisfies readonly TariffRule[];

const unitRules = [
  { chargeType: "Passenger", basis: "perPassenger", rateMinor: 200 },
  { chargeType: "Cargo", basis: "perCargoKg", rateMinor: 15 },
  { chargeType: "MTOW", basis: "per1000KgMtow", rateMinor: 350 },
  { chargeType: "Runway", basis: "flat", rateMinor: 6000 },
  {
    chargeType: "Holding hourly",
    basis: "perHour",
    time: "holding",
    rateMinor: 250,
  },
  {
    chargeType: "Holding minutes",
    basis: "perMinute",
    time: "holding",
    rateMinor: 62,
  },
  ...parkingRules,
] as const satisfies readonly TariffRule[];

const priority = {
  chargeType: "Priority",
  basis: "percentage",
  effect: "surcharge",
  rateBps: 5000,
  conditions: { priority: true },
} satisfies TariffRule;

const discount = {
  chargeType: "Discount",
  basis: "percentage",
  effect: "discount",
  rateBps: 1000,
} satisfies TariffRule;

const bdt = {
  movement: arrival,
  airportTimeZone: "Asia/Dhaka",
  vatRateBps: 1500,
  currency: "BDT",
  rules: [...unitRules, priority, discount],
} satisfies PricingInput;

function expectInvoiceInvariants(result: ReturnType<typeof priceMovement>) {
  const { lines, subtotalMinor, vatMinor, totalMinor } = result;
  const amounts = lines.flatMap((line) => [
    line.amountMinor,
    line.baseAmountMinor,
  ]);
  expect(
    [...amounts, subtotalMinor, vatMinor, totalMinor].every(
      Number.isSafeInteger,
    ),
  ).toBe(true);
  expect(subtotalMinor).toBe(
    lines.reduce((sum, line) => sum + line.amountMinor, 0),
  );
  expect(totalMinor).toBe(subtotalMinor + vatMinor);
  expect(totalMinor).toBeGreaterThanOrEqual(0);
}

describe("priceMovement invariants", () => {
  it.each([
    { movement: arrival, currency: "BDT" },
    { movement: arrival, currency: "USD", bdtPerUsd: "125.20" },
    { movement: departure, currency: "BDT" },
    { movement: departure, currency: "USD", bdtPerUsd: "125.20" },
  ] as const)(
    "sums integer lines for a $movement.direction in $currency",
    (facts) => {
      const result = priceMovement({ ...bdt, ...facts });
      expectInvoiceInvariants(result);
      expect(result.lines.map((line) => line.type)).toEqual([
        "Passenger",
        "Cargo",
        "MTOW",
        "Runway",
        ...(facts.movement.direction === "arrival"
          ? ["Holding hourly", "Holding minutes"]
          : ["Stand hourly", "Stand minutes", "Overnight Parking"]),
        "Priority",
        "Discount",
      ]);
    },
  );

  it.each([arrival, departure])(
    "preserves the input and is deterministic for $direction",
    (movement) => {
      const input = structuredClone({ ...bdt, movement });
      const before = structuredClone(input);
      const first = priceMovement(input);
      expect(input).toEqual(before);
      expect(priceMovement(input)).toEqual(first);
      expect(input).toEqual(before);
    },
  );

  it.each([arrival, departure])(
    "has the same BDT and USD $direction total at an Exchange rate of one",
    (movement) => {
      const input = { ...bdt, movement };
      const usd = priceMovement({ ...input, currency: "USD", bdtPerUsd: "1" });
      expect(usd.totalMinor).toBe(priceMovement(input).totalMinor);
    },
  );

  it.each([0, 1, 10, 11, 25, 31])(
    "has the same subtotal for %i passengers with equal slab rates",
    (passengers) => {
      const movement = { ...arrival, passengers };
      const rule = { chargeType: "Passenger", basis: "perPassenger" } as const;
      const rated = priceMovement({
        ...bdt,
        movement,
        rules: [{ ...rule, rateMinor: 123 }],
      });
      const slabbed = priceMovement({
        ...bdt,
        movement,
        rules: [
          {
            ...rule,
            slabs: [
              { upTo: 10, rateMinor: 123 },
              { upTo: 25, rateMinor: 123 },
              { upTo: null, rateMinor: 123 },
            ],
          },
        ],
      });
      expect(slabbed.subtotalMinor).toBe(rated.subtotalMinor);
    },
  );

  it("gives a zero-length stay no Parking or overnight line", () => {
    const result = priceMovement({
      ...bdt,
      movement: { ...departure, parkingStartedAt: departure.happenedAt },
      rules: [
        ...parkingRules,
        {
          chargeType: "Overnight service",
          basis: "flat",
          rateMinor: 150,
          conditions: { overnight: true },
        },
      ],
    });
    expect(result.lines).toEqual([]);
  });

  it("counts 23:59 to 00:01 in Dhaka as one parking night", () => {
    const result = priceMovement({
      ...bdt,
      movement: {
        ...departure,
        parkingStartedAt: new Date("2026-12-10T17:59:00Z"),
        happenedAt: new Date("2026-12-10T18:01:00Z"),
      },
      rules: [parkingRules[1], parkingRules[2]],
    });
    expect(
      result.lines.map((line) => [line.type, line.quantity, line.amountMinor]),
    ).toEqual([
      ["Stand minutes", 2, 100],
      ["Overnight Parking", 1, 300],
    ]);
  });

  it("applies a priority surcharge to all matching charges, including Parking", () => {
    const result = priceMovement({
      ...bdt,
      movement: {
        ...departure,
        parkingStartedAt: new Date(
          departure.happenedAt.getTime() - 120 * minuteMs,
        ),
      },
      rules: [
        { chargeType: "Departure", basis: "flat", rateMinor: 6000 },
        parkingRules[0],
        priority,
      ],
    });
    // 50% of the 6,000-paisa departure charge and 4,000-paisa stand charge is 5,000 paisa.
    expect(result.lines.map((line) => [line.type, line.amountMinor])).toEqual([
      ["Departure", 6000],
      ["Stand hourly", 4000],
      ["Priority", 5000],
    ]);
    expect(result.subtotalMinor).toBe(15_000);
  });

  it("accepts a 100% discount and 100% VAT when the subtotal is zero", () => {
    const result = priceMovement({
      ...bdt,
      rules: [unitRules[3], { ...discount, rateBps: 10_000 }],
      vatRateBps: 10_000,
    });
    expect([result.subtotalMinor, result.vatMinor, result.totalMinor]).toEqual([
      0, 0, 0,
    ]);
  });

  it("preserves invoice invariants for 2,000 seeded Movements", () => {
    let seed = 0x725f2d91;
    const randomInt = (max: number) => {
      seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
      return Math.floor((seed / 2 ** 32) * (max + 1));
    };

    for (let index = 0; index < 2000; index++) {
      const happenedAt = new Date(
        arrival.happenedAt.getTime() + randomInt(365 * 24 * 60) * minuteMs,
      );
      const common = {
        ...arrival,
        happenedAt,
        passengers: randomInt(400),
        cargoKg: randomInt(500_000) / 10,
        mtowKg: randomInt(800_000) / 2,
        priority: index === 0 || randomInt(1) === 1,
      };
      const movement: PricingInput["movement"] =
        randomInt(1) === 0
          ? { ...common, holdingMinutes: randomInt(600) / 2 }
          : {
              ...common,
              direction: "departure",
              parkingStartedAt: new Date(
                happenedAt.getTime() - randomInt(5 * 24 * 60) * minuteMs,
              ),
            };
      const billing =
        randomInt(1) === 0
          ? { currency: "BDT" as const }
          : {
              currency: "USD" as const,
              bdtPerUsd: String(100 + randomInt(3000) / 100),
            };
      const rateBps = index === 0 ? 10_000 : randomInt(10_000);
      const result = priceMovement({
        ...bdt,
        ...billing,
        movement,
        rules: [...unitRules, priority, { ...discount, rateBps }],
      });
      expectInvoiceInvariants(result);
    }
  });
});
