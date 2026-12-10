import { z } from "zod";

const routeSchema = z.enum(["domestic", "international"]);
const landingRequest = {
  flightNumber: z.string().trim().toUpperCase().min(1, "Enter a flight number").max(24),
  aircraftId: z.uuid(),
  operatorId: z.uuid(),
  route: routeSchema,
};

export const requestLandingSchema = z.discriminatedUnion("traffic", [
  z.strictObject({ ...landingRequest, traffic: z.literal("passenger"), passengers: z.int32().nonnegative() }),
  z.strictObject({ ...landingRequest, traffic: z.literal("cargo"), cargoKg: z.number().nonnegative() }),
]);
export type RequestLandingInput = z.infer<typeof requestLandingSchema>;

export const ARRIVAL_STATE_LABELS = {
  landing_requested: "Landing requested",
  cleared_to_land: "Cleared to land",
  landed: "Landed",
  on_stand: "On stand",
} as const;

export type ArrivalState = keyof typeof ARRIVAL_STATE_LABELS;
export type MovementLocation = { id: string; designator: string };
export type ArrivalEntry = {
  state: ArrivalState;
  sequence: number;
  actorId: string;
  occurredAt: string;
  runway: MovementLocation | null;
  stand: MovementLocation | null;
};

export type Arrival = {
  id: string;
  flightNumber: string;
  route: z.infer<typeof routeSchema>;
  passengers: number | null;
  cargoKg: number | null;
  aircraft: { id: string; registration: string };
  operator: { id: string; name: string };
  latestEntry: ArrivalEntry;
};

export const clearToLandSchema = z.strictObject({ runwayId: z.uuid() });
export type ClearToLandInput = z.infer<typeof clearToLandSchema>;

export type ArrivalRunway = MovementLocation & { unavailableReason: string | null };

export const assignStandSchema = z.strictObject({ standId: z.uuid() });
export type AssignStandInput = z.infer<typeof assignStandSchema>;

export type ArrivalAircraft = Arrival["aircraft"] & Pick<Arrival, "operator">;
export type ArrivalOptions = {
  timezone: string;
  aircraft: ArrivalAircraft[];
  runways: ArrivalRunway[];
  stands: MovementLocation[];
};
