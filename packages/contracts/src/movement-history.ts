import { z } from "zod";
import type { ArrivalState, HoldArrivalInput, MovementLocation } from "./arrivals";
import type { DepartureState } from "./departures";

const correctionReason = z.string().trim().min(1, "Enter a correction reason").max(500);

export const correctMovementSchema = z.discriminatedUnion("field", [
  z.strictObject({ field: z.literal("passengers"), newValue: z.int32().nonnegative(), reason: correctionReason }),
  z.strictObject({ field: z.literal("cargoKg"), newValue: z.number().finite().nonnegative(), reason: correctionReason }),
]);
export type CorrectMovementInput = z.infer<typeof correctMovementSchema>;

export type MovementStateEvent = {
  type: "state";
  state: ArrivalState | DepartureState;
  sequence: number;
  actorId: string;
  occurredAt: string;
  runway: MovementLocation | null;
  stand: MovementLocation | null;
  delayReason: HoldArrivalInput["delayReason"] | null;
};

export type MovementCorrectionEvent = {
  type: "correction";
  field: "passengers" | "cargoKg";
  oldValue: number;
  newValue: number;
  reason: string;
  sequence: number;
  actorId: string;
  occurredAt: string;
};

export type MovementHistoryEvent = MovementStateEvent | MovementCorrectionEvent;

export type MovementHistoryView = {
  movementId: string;
  direction: "arrival" | "departure";
  flightNumber: string;
  passengers: number | null;
  cargoKg: number | null;
  events: MovementHistoryEvent[];
};

export type MovementSummary = Omit<MovementHistoryView, "events"> & {
  latestState: ArrivalState | DepartureState;
  latestStateAt: string;
};
