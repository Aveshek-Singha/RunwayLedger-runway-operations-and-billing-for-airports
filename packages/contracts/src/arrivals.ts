import { z } from "zod";

const routeSchema = z.enum(["domestic", "international"]);
const landingRequest = {
  flightNumber: z.string().trim().toUpperCase().min(1, "Enter a flight number").max(24),
  aircraftId: z.uuid(),
  operatorId: z.uuid(),
  route: routeSchema,
  priority: z.boolean().optional(),
  emergency: z.boolean().optional(),
};

export const requestLandingSchema = z.discriminatedUnion("traffic", [
  z.strictObject({ ...landingRequest, traffic: z.literal("passenger"), passengers: z.int32().nonnegative() }),
  z.strictObject({ ...landingRequest, traffic: z.literal("cargo"), cargoKg: z.number().nonnegative() }),
]);
export type RequestLandingInput = z.infer<typeof requestLandingSchema>;

export const ARRIVAL_STATE_LABELS = {
  landing_requested: "Landing requested",
  holding: "Holding",
  cleared_to_land: "Cleared to land",
  landed: "Landed",
  on_stand: "On stand",
} as const;

export type ArrivalState = keyof typeof ARRIVAL_STATE_LABELS;

export const DELAY_REASON_LABELS = {
  runway_occupied: "Runway occupied",
  runway_closed: "Runway closed",
  runway_maintenance: "Runway under maintenance",
  outside_operating_hours: "Outside Airport operating hours",
  no_runway_configured: "No runway configured",
} as const;

export const holdArrivalSchema = z.strictObject({
  delayReason: z.enum([
    "runway_occupied", "runway_closed", "runway_maintenance", "outside_operating_hours", "no_runway_configured",
  ]),
});
export type HoldArrivalInput = z.infer<typeof holdArrivalSchema>;
export type MovementLocation = { id: string; designator: string };
export type ArrivalEntry = {
  state: ArrivalState;
  sequence: number;
  actorId: string;
  occurredAt: string;
  runway: MovementLocation | null;
  stand: MovementLocation | null;
  delayReason: HoldArrivalInput["delayReason"] | null;
};

export type Arrival = {
  id: string;
  flightNumber: string;
  route: z.infer<typeof routeSchema>;
  passengers: number | null;
  cargoKg: number | null;
  holdingMinutes: number;
  requestedAt: string;
  priority: boolean;
  emergency: boolean;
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
