import { z } from "zod";
import { type Arrival, type ArrivalEntry, type MovementLocation, holdArrivalSchema, requestLandingSchema } from "./arrivals";

export const requestTakeoffSchema = z.strictObject({
  details: requestLandingSchema,
  parking: z.union([z.strictObject({ arrivalId: z.uuid() }), z.strictObject({ standId: z.uuid() })]),
});
export type RequestTakeoffInput = z.infer<typeof requestTakeoffSchema>;

export const waitAtStandSchema = holdArrivalSchema;
export type WaitAtStandInput = z.infer<typeof waitAtStandSchema>;
export const clearForTakeoffSchema = z.strictObject({ runwayId: z.uuid() });
export type ClearForTakeoffInput = z.infer<typeof clearForTakeoffSchema>;

export const DEPARTURE_STATE_LABELS = {
  takeoff_requested: "Take-off requested",
  waiting_at_stand: "Waiting at stand",
  cleared_for_takeoff: "Cleared for take-off",
  departed: "Departed",
} as const;
export type DepartureState = keyof typeof DEPARTURE_STATE_LABELS;
export type Departure = Omit<Arrival, "holdingMinutes" | "latestEntry"> & {
  arrivalId: string | null;
  timeOnStandMinutes: number | null;
  waitingMinutes: number;
  latestEntry: Omit<ArrivalEntry, "state"> & { state: DepartureState };
};

export type ParkedArrival = Pick<Arrival, "id" | "flightNumber" | "aircraft" | "operator"> & { stand: MovementLocation };
export type DepartureOperations = { movements: Departure[]; parkedArrivals: ParkedArrival[] };
