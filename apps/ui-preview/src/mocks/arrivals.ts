import type { Arrival, ArrivalOptions } from "@runwayledger/contracts";
import { operators, stands } from "./registry";
import { id } from "./ids";

const [exampleAir, sampleCargo, demoCharter] = operators as [(typeof operators)[0], (typeof operators)[0], (typeof operators)[0]];
const ref = (operator: typeof exampleAir) => ({ id: operator.id, name: operator.name });

/** A01, A02 and B01 are occupied on the board. B02 is available. */
export const freeStands = stands.filter((stand) => stand.designator === "B02");

export const arrivalOptions: ArrivalOptions = {
  timezone: "Asia/Dhaka",
  aircraft: [
    { id: id(401), registration: "S2-AAA", operator: ref(exampleAir) },
    { id: id(402), registration: "S2-AAB", operator: ref(sampleCargo) },
    { id: id(403), registration: "S2-AAC", operator: ref(demoCharter) },
    { id: id(404), registration: "S2-AAD", operator: ref(exampleAir) },
  ],
  runways: [
    { id: id(501), designator: "14/32", unavailableReason: null },
    { id: id(502), designator: "09/27", unavailableReason: "Closed for maintenance" },
  ],
  stands: stands.map(({ id: standId, designator }) => ({ id: standId, designator })),
};

const entry = (
  state: Arrival["latestEntry"]["state"],
  sequence: number,
  occurredAt: string,
  runway: string | null = null,
  delayReason: Arrival["latestEntry"]["delayReason"] = null,
): Arrival["latestEntry"] => ({
  state,
  sequence,
  actorId: id(601),
  occurredAt,
  runway: runway ? { id: id(501), designator: runway } : null,
  stand: null,
  delayReason,
});

export const arrivals: Arrival[] = [
  {
    id: id(701),
    flightNumber: "EX 101",
    route: "domestic",
    passengers: 64,
    cargoKg: null,
    holdingMinutes: 0,
    requestedAt: "2026-12-10T03:25:00.000Z",
    priority: false,
    emergency: false,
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
    holdingMinutes: 0,
    requestedAt: "2026-12-10T03:52:00.000Z",
    priority: true,
    emergency: false,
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
    holdingMinutes: 6,
    requestedAt: "2026-12-10T02:58:00.000Z",
    priority: false,
    emergency: false,
    aircraft: { id: id(403), registration: "S2-AAC" },
    operator: ref(demoCharter),
    latestEntry: entry("landed", 4, "2026-12-10T03:20:00.000Z", "14/32"),
  },
  {
    id: id(704),
    flightNumber: "EX 214",
    route: "domestic",
    passengers: 48,
    cargoKg: null,
    holdingMinutes: 12,
    requestedAt: "2026-12-10T03:33:00.000Z",
    priority: false,
    emergency: false,
    aircraft: { id: id(404), registration: "S2-AAD" },
    operator: ref(exampleAir),
    latestEntry: entry("holding", 2, "2026-12-10T03:35:00.000Z", null, "runway_occupied"),
  },
];
