import type { Airport } from "@runwayledger/contracts";
import { id } from "./ids";

export const airports: Airport[] = [
  {
    id: id(1),
    name: "Hazrat Shahjalal International",
    icaoCode: "VGHS",
    iataCode: "DAC",
    timezone: "Asia/Dhaka",
    baseCurrency: "BDT",
    vatRateBasisPoints: 1500,
    createdAt: "2026-11-02T04:00:00.000Z",
  },
  {
    id: id(2),
    name: "Cox's Bazar",
    icaoCode: "VGCB",
    iataCode: "CXB",
    timezone: "Asia/Dhaka",
    baseCurrency: "BDT",
    vatRateBasisPoints: 1500,
    createdAt: "2026-11-02T04:10:00.000Z",
  },
];

export const activeAirport = airports[0]!;
