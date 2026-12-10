import type { Arrival, Departure, DepartureState, HoldArrivalInput, ParkedArrival } from "@runwayledger/contracts";
import { arrivals } from "./arrivals";
import { operators } from "./registry";
import { id } from "./ids";

const [exampleAir, sampleCargo] = operators as [(typeof operators)[0], (typeof operators)[0]];
const ref = (operator: typeof exampleAir) => ({ id: operator.id, name: operator.name });

/** Arrivals waiting for landing clearance, in the board's order: emergency, then priority, then request time. */
export function landingQueue(list: Arrival[] = arrivals): Arrival[] {
  return list
    .filter((arrival) => arrival.latestEntry.state === "landing_requested" || arrival.latestEntry.state === "holding")
    .sort((a, b) => Number(b.emergency) - Number(a.emergency) || Number(b.priority) - Number(a.priority) || a.requestedAt.localeCompare(b.requestedAt));
}

/** Arrivals past landing clearance and still to reach a stand. */
export const afterLandingClearance = arrivals.filter((arrival) => arrival.latestEntry.state === "cleared_to_land" || arrival.latestEntry.state === "landed");

/** Aircraft on a stand after a recorded Arrival: a take-off request can pair with one. */
export const parkedArrivals: ParkedArrival[] = [
  {
    id: id(710),
    flightNumber: "SCL 18",
    aircraft: { id: id(405), registration: "S2-AAE" },
    operator: ref(sampleCargo),
    stand: { id: id(303), designator: "B01" },
  },
];

const departureEntry = (
  state: DepartureState,
  sequence: number,
  occurredAt: string,
  stand: string,
  delayReason: HoldArrivalInput["delayReason"] | null = null,
  runway: string | null = null,
): Departure["latestEntry"] => ({
  state,
  sequence,
  actorId: id(601),
  occurredAt,
  runway: runway ? { id: id(501), designator: runway } : null,
  stand: { id: stand === "B01" ? id(303) : stand === "A02" ? id(302) : id(301), designator: stand },
  delayReason,
});

export const departures: Departure[] = [
  {
    id: id(720),
    flightNumber: "SCL 19",
    route: "international",
    passengers: null,
    cargoKg: 8000,
    requestedAt: "2026-12-10T04:05:00.000Z",
    priority: false,
    emergency: false,
    aircraft: { id: id(405), registration: "S2-AAE" },
    operator: ref(sampleCargo),
    arrivalId: id(710),
    timeOnStandMinutes: 2635,
    waitingMinutes: 0,
    latestEntry: departureEntry("takeoff_requested", 1, "2026-12-10T04:05:00.000Z", "B01"),
  },
  {
    id: id(721),
    flightNumber: "EX 99",
    route: "domestic",
    passengers: 52,
    cargoKg: null,
    requestedAt: "2026-12-10T03:48:00.000Z",
    priority: false,
    emergency: false,
    aircraft: { id: id(407), registration: "S2-AAG" },
    operator: ref(exampleAir),
    arrivalId: null,
    timeOnStandMinutes: null,
    waitingMinutes: 9,
    latestEntry: departureEntry("waiting_at_stand", 2, "2026-12-10T03:50:00.000Z", "A02", "runway_occupied"),
  },
  {
    id: id(722),
    flightNumber: "EX 97",
    route: "domestic",
    passengers: 61,
    cargoKg: null,
    requestedAt: "2026-12-10T03:30:00.000Z",
    priority: false,
    emergency: false,
    aircraft: { id: id(406), registration: "S2-AAF" },
    operator: ref(exampleAir),
    arrivalId: id(711),
    timeOnStandMinutes: 1460,
    waitingMinutes: 0,
    latestEntry: departureEntry("cleared_for_takeoff", 2, "2026-12-10T03:44:00.000Z", "A01", null, "14/32"),
  },
];

export function takeoffQueue(list: Departure[] = departures): Departure[] {
  return list
    .filter((departure) => departure.latestEntry.state === "takeoff_requested" || departure.latestEntry.state === "waiting_at_stand")
    .sort((a, b) => Number(b.emergency) - Number(a.emergency) || Number(b.priority) - Number(a.priority) || a.requestedAt.localeCompare(b.requestedAt));
}

export const afterTakeoffClearance = departures.filter((departure) => departure.latestEntry.state === "cleared_for_takeoff");

/** A Movement's history, as #13 asks for it: every state, time, user, runway, stand, delay reason and correction. */
export type HistoryEntry = {
  sequence: number;
  occurredAt: string;
  actorName: string;
  kind: "state" | "correction";
  /** For a state: its label. For a correction: the field corrected. */
  title: string;
  detail: string;
};

export const dm7History: HistoryEntry[] = [
  { sequence: 1, occurredAt: "2026-12-10T02:58:00.000Z", actorName: "Sample Controller", kind: "state", title: "Landing requested", detail: "112 passengers, international, S2-AAC" },
  { sequence: 2, occurredAt: "2026-12-10T03:02:00.000Z", actorName: "Sample Controller", kind: "state", title: "Holding", detail: "Runway occupied" },
  { sequence: 3, occurredAt: "2026-12-10T03:08:00.000Z", actorName: "Sample Controller", kind: "state", title: "Cleared to land", detail: "Runway 14/32" },
  { sequence: 4, occurredAt: "2026-12-10T03:20:00.000Z", actorName: "Sample Controller", kind: "state", title: "Landed", detail: "Runway 14/32" },
  { sequence: 5, occurredAt: "2026-12-10T03:40:00.000Z", actorName: "Sample Controller", kind: "correction", title: "Passengers corrected", detail: "112 to 120. Reason: the load sheet was re-counted." },
];

/** Completed Movements over four days: the sample every report reads. Times are UTC; the Airport is UTC+06:00. */
export type LoggedMovement = {
  id: string;
  flightNumber: string;
  direction: "arrival" | "departure";
  operatorName: string;
  registration: string;
  runway: string;
  requestedAt: string;
  clearedAt: string;
  completedAt: string;
  /** Holding before landing clearance, or waiting at stand before take-off clearance. */
  delayMinutes: number;
  delayReason: string | null;
  clearedBy: string;
};

const log = (
  n: number,
  flightNumber: string,
  direction: LoggedMovement["direction"],
  operatorName: string,
  registration: string,
  day: string,
  [requested, cleared, completed]: [string, string, string],
  delayMinutes = 0,
): LoggedMovement => ({
  id: id(n),
  flightNumber,
  direction,
  operatorName,
  registration,
  runway: "14/32",
  requestedAt: `${day}T${requested}:00.000Z`,
  clearedAt: `${day}T${cleared}:00.000Z`,
  completedAt: `${day}T${completed}:00.000Z`,
  delayMinutes,
  delayReason: delayMinutes > 0 ? "Runway occupied" : null,
  clearedBy: "Sample Controller",
});

export const movementLog: LoggedMovement[] = [
  log(1301, "EX 91", "arrival", "Example Air", "S2-AAA", "2026-12-07", ["03:00", "03:02", "03:12"]),
  log(1302, "EX 92", "departure", "Example Air", "S2-AAA", "2026-12-07", ["05:00", "05:01", "05:12"]),
  log(1303, "DM 3", "arrival", "Demo Charter", "S2-AAC", "2026-12-08", ["04:00", "04:09", "04:20"], 9),
  log(1304, "SCL 18", "arrival", "Sample Cargo Lines", "S2-AAE", "2026-12-08", ["08:00", "08:01", "08:10"]),
  log(1305, "DM 5", "arrival", "Demo Charter", "S2-AAC", "2026-12-08", ["14:40", "14:50", "15:00"], 10),
  log(1306, "DM 6", "departure", "Demo Charter", "S2-AAC", "2026-12-09", ["01:50", "01:55", "02:00"]),
  log(1307, "EX 95", "arrival", "Example Air", "S2-AAA", "2026-12-09", ["02:55", "03:00", "03:10"], 5),
  log(1308, "EX 96", "departure", "Example Air", "S2-AAA", "2026-12-09", ["06:00", "06:05", "06:10"], 5),
  log(1309, "EX 300", "departure", "Example Air", "S2-AAG", "2026-12-09", ["07:50", "07:55", "08:00"]),
  log(1310, "SCL 22", "arrival", "Sample Cargo Lines", "S2-AAB", "2026-12-10", ["01:30", "01:31", "01:40"]),
  log(1311, "DM 7", "arrival", "Demo Charter", "S2-AAC", "2026-12-10", ["02:58", "03:08", "03:20"], 6),
];
