import type { Arrival } from "./arrivals";

import type { Departure } from "./departures";

export const LIVE_BOARD_ROLES = ["atc", "management"] as const;
export const MOVEMENTS_CHANGED = "movements:changed";
export type LiveBoardEvents = { [MOVEMENTS_CHANGED]: () => void };

export type LiveBoard = {
  landing: Arrival[];
  takeoff: Departure[];
};
