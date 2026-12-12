import type { AircraftType, Operator, Stand } from "@runwayledger/contracts";
import { id } from "./ids";

/** Sample Operators: names read as samples, contacts use example.com. */
export const operators: Operator[] = [
  { id: id(101), name: "Example Air", icaoCode: "EXA", iataCode: "EX", billingContact: "billing@example.com", type: "domestic", billingCurrency: "BDT", retiredAt: null },
  { id: id(102), name: "Sample Cargo Lines", icaoCode: "SCL", iataCode: null, billingContact: "accounts@example.com", type: "international", billingCurrency: "USD", retiredAt: null },
  { id: id(103), name: "Demo Charter", icaoCode: "DMC", iataCode: "DM", billingContact: "ops@example.com", type: "international", billingCurrency: "BDT", retiredAt: null },
];

export const aircraftTypes: AircraftType[] = [
  { id: id(201), icaoCode: "AT76", category: "Turboprop", mtowKg: 23000, seats: 70 },
  { id: id(202), icaoCode: "DH8D", category: "Turboprop", mtowKg: 29000, seats: 78 },
  { id: id(203), icaoCode: "A320", category: "Narrow-body jet", mtowKg: 78000, seats: 180 },
  { id: id(204), icaoCode: "B738", category: "Narrow-body jet", mtowKg: 79000, seats: 189 },
];

export const stands: Stand[] = [
  { id: id(301), designator: "A01", retiredAt: null },
  { id: id(302), designator: "A02", retiredAt: null },
  { id: id(303), designator: "B01", retiredAt: null },
  { id: id(304), designator: "B02", retiredAt: null },
];
