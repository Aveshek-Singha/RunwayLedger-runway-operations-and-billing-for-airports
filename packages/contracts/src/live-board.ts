import type { Arrival } from "./arrivals";

type TakeoffQueueItem = Pick<Arrival, "id" | "flightNumber" | "aircraft" | "operator" | "requestedAt" | "priority" | "emergency">;

export const LIVE_BOARD_ROLES = ["atc", "management"] as const;
export const MOVEMENTS_CHANGED = "movements:changed";
export type LiveBoardEvents = { [MOVEMENTS_CHANGED]: () => void };

export type LiveBoard = {
  landing: Arrival[];
  takeoff: TakeoffQueueItem[];
};
