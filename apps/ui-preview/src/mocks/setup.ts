import type { Aircraft, AirportMember, AuditEntry, OperatingHours, Runway, RunwayStatusChange, TariffVersion } from "@runwayledger/contracts";
import { aircraftTypes, operators } from "./registry";
import { tariffVersion } from "./billing";
import { id } from "./ids";

/** Sample Airport users at DAC: one per role, on example.com. */
export const members: AirportMember[] = [
  { userId: id(602), name: "Sample Admin", email: "admin@example.com", role: "airport_admin" },
  { userId: id(601), name: "Sample Controller", email: "atc@example.com", role: "atc" },
  { userId: id(603), name: "Sample Finance", email: "finance@example.com", role: "finance" },
  { userId: id(604), name: "Sample Manager", email: "management@example.com", role: "management" },
];

export const runways: Runway[] = [
  { id: id(501), designator: "14/32", status: "open", statusChangedAt: "2026-11-02T04:30:00.000Z", retiredAt: null },
  { id: id(502), designator: "09/27", status: "maintenance", statusChangedAt: "2026-12-09T22:00:00.000Z", retiredAt: null },
  { id: id(503), designator: "05/23", status: "closed", statusChangedAt: "2026-11-20T08:00:00.000Z", retiredAt: "2026-11-25T08:00:00.000Z" },
];

export const runwayHistory: Record<string, RunwayStatusChange[]> = {
  [id(502)]: [
    { status: "open", changedAt: "2026-11-02T04:31:00.000Z" },
    { status: "maintenance", changedAt: "2026-12-09T22:00:00.000Z" },
  ],
};

/** 06:00 to 24:00 every day, set the way the web app asks: split at midnight, 24:00 for midnight. */
export const operatingHours: OperatingHours = {
  timezone: "Asia/Dhaka",
  windows: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, opensAt: "06:00", closesAt: "24:00" })),
};

export const configurationAudit: AuditEntry[] = [
  {
    id: id(1101), actorId: id(602), actorName: "Sample Admin", action: "change", resourceType: "runway", resourceId: id(502),
    before: { status: "open" }, after: { status: "maintenance" }, occurredAt: "2026-12-09T22:00:00.000Z",
  },
  {
    id: id(1102), actorId: id(602), actorName: "Sample Admin", action: "create", resourceType: "operating_hours", resourceId: id(1201),
    before: null, after: { windows: "06:00 to 24:00, every day" }, occurredAt: "2026-11-02T05:00:00.000Z",
  },
  {
    id: id(1103), actorId: id(602), actorName: "Sample Admin", action: "retire", resourceType: "runway", resourceId: id(503),
    before: { retiredAt: null }, after: { retiredAt: "2026-11-25T08:00:00.000Z" }, occurredAt: "2026-11-25T08:00:00.000Z",
  },
];

export const aircraftTypeAudit: AuditEntry[] = [
  {
    id: id(1104), actorId: id(605), actorName: "Sample Super Admin", action: "change", resourceType: "aircraft_type", resourceId: aircraftTypes[1]!.id,
    before: { seats: 74 }, after: { seats: 78 }, occurredAt: "2026-11-15T06:00:00.000Z",
  },
  {
    id: id(1105), actorId: id(605), actorName: "Sample Super Admin", action: "create", resourceType: "aircraft_type", resourceId: aircraftTypes[3]!.id,
    before: null, after: { icaoCode: "B738" }, occurredAt: "2026-11-01T06:00:00.000Z",
  },
];

const [exampleAir, sampleCargo, demoCharter] = operators as [(typeof operators)[0], (typeof operators)[0], (typeof operators)[0]];
const [at76, dh8d, a320, b738] = aircraftTypes as [(typeof aircraftTypes)[0], (typeof aircraftTypes)[0], (typeof aircraftTypes)[0], (typeof aircraftTypes)[0]];

/** The registered fleet. Registrations follow the S2- prefix pattern the contract's own hint uses. */
export const fleet: Aircraft[] = [
  { id: id(401), registration: "S2-AAA", aircraftTypeId: at76.id, operatorId: exampleAir.id, retiredAt: null },
  { id: id(402), registration: "S2-AAB", aircraftTypeId: a320.id, operatorId: sampleCargo.id, retiredAt: null },
  { id: id(403), registration: "S2-AAC", aircraftTypeId: a320.id, operatorId: demoCharter.id, retiredAt: null },
  { id: id(404), registration: "S2-AAD", aircraftTypeId: dh8d.id, operatorId: exampleAir.id, retiredAt: null },
  { id: id(405), registration: "S2-AAE", aircraftTypeId: a320.id, operatorId: sampleCargo.id, retiredAt: null },
  { id: id(406), registration: "S2-AAF", aircraftTypeId: dh8d.id, operatorId: exampleAir.id, retiredAt: null },
  { id: id(407), registration: "S2-AAG", aircraftTypeId: at76.id, operatorId: exampleAir.id, retiredAt: null },
];

/**
 * The Tariff timeline: November's version ended when December's began; both priced Movements, so both are read-only.
 * January's is set ahead and still open to change.
 */
export const tariffVersions: TariffVersion[] = [
  { ...tariffVersion, id: id(800), effectiveFrom: "2026-11-01", effectiveTo: "2026-12-01", usedAt: "2026-11-03T05:00:00.000Z" },
  { ...tariffVersion, effectiveTo: "2027-01-01", usedAt: "2026-12-07T06:00:00.000Z" },
  { ...tariffVersion, id: id(802), effectiveFrom: "2027-01-01", effectiveTo: null, usedAt: null },
];
