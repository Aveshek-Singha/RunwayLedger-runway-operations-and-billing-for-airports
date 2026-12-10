import type { Arrival, ArrivalOptions } from "@runwayledger/contracts";
import { operators, stands } from "./registry";
import { id } from "./ids";

const [exampleAir, sampleCargo, demoCharter] = operators as [(typeof operators)[0], (typeof operators)[0], (typeof operators)[0]];
const ref = (operator: typeof exampleAir) => ({ id: operator.id, name: operator.name });

export const arrivalOptions: ArrivalOptions = {
  timezone: "Asia/Dhaka",
  aircraft: [
    { id: id(401), registration: "S2-AAA", operator: ref(exampleAir) },
    { id: id(402), registration: "S2-AAB", operator: ref(sampleCargo) },
    { id: id(403), registration: "S2-AAC", operator: ref(demoCharter) },
  ],
  runways: [
    { id: id(501), designator: "14/32", unavailableReason: null },
    { id: id(502), designator: "09/27", unavailableReason: "Closed for maintenance" },
  ],
  stands: stands.map(({ id: standId, designator }) => ({ id: standId, designator })),
};

const entry = (state: Arrival["latestEntry"]["state"], sequence: number, occurredAt: string, runway: string | null = null): Arrival["latestEntry"] => ({
  state,
  sequence,
  actorId: id(601),
  occurredAt,
  runway: runway ? { id: id(501), designator: runway } : null,
  stand: null,
});

export const arrivals: Arrival[] = [
  {
    id: id(701),
    flightNumber: "EX 101",
    route: "domestic",
    passengers: 64,
    cargoKg: null,
    aircraft: { id: id(401), registration: "S2-AAA" },
    operator: ref(exampleAir),
    latestEntry: entry("cleared_to_land", 2, "2026-12-10T03:41:00.000Z", "14/32"),
  },
  {
    id: id(702),
    flightNumber: "SCL 20",
    route: "international",
    passengers: null,
    cargoKg: 12000,
    aircraft: { id: id(402), registration: "S2-AAB" },
    operator: ref(sampleCargo),
    latestEntry: entry("landing_requested", 1, "2026-12-10T03:52:00.000Z"),
  },
  {
    id: id(703),
    flightNumber: "DM 7",
    route: "international",
    passengers: 120,
    cargoKg: null,
    aircraft: { id: id(403), registration: "S2-AAC" },
    operator: ref(demoCharter),
    latestEntry: entry("landed", 3, "2026-12-10T03:20:00.000Z", "14/32"),
  },
];
