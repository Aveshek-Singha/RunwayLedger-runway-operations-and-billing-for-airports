import type { ExchangeRate, TariffVersion } from "@runwayledger/contracts";
import { id } from "./ids";

/** Round sample rates in BDT minor units (paisa). */
export const tariffVersion: TariffVersion = {
  id: id(801),
  effectiveFrom: "2026-12-01",
  effectiveTo: null,
  approvedById: id(602),
  approvedByName: "Sample Admin",
  baseCurrency: "BDT",
  usedAt: null,
  rules: [
    { chargeType: "Landing charge", basis: "per1000KgMtow", rateMinor: 50000, conditions: { direction: "arrival" } },
    { chargeType: "Passenger charge", basis: "perPassenger", rateMinor: 20000 },
    { chargeType: "Cargo charge", basis: "perCargoKg", rateMinor: 500 },
    { chargeType: "Holding charge", basis: "perMinute", time: "holding", rateMinor: 10000 },
    { chargeType: "Parking charge", basis: "perHour", time: "parking", rateMinor: 100000, conditions: { direction: "departure" } },
    { chargeType: "Overnight parking", basis: "perParkingNight", rateMinor: 250000, conditions: { direction: "departure", overnight: true } },
  ],
};

export const exchangeRates: ExchangeRate[] = [
  { id: id(901), effectiveDate: "2026-12-01", bdtPerUsd: "120.00", recordedAt: "2026-11-30T06:00:00.000Z" },
  { id: id(902), effectiveDate: "2026-11-01", bdtPerUsd: "119.50", recordedAt: "2026-10-31T06:00:00.000Z" },
];
