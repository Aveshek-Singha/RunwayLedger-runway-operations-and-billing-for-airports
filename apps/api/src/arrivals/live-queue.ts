import type { Arrival, LiveBoard } from "@runwayledger/contracts";
import type { ArrivalsService } from "./arrivals.service";
import type { DeparturesService } from "./departures.service";

type QueueItem = Pick<Arrival, "id" | "requestedAt" | "emergency" | "priority">;

function urgency(movement: QueueItem): number {
  if (movement.emergency) return 2;
  return movement.priority ? 1 : 0;
}

function compareQueueItems(a: QueueItem, b: QueueItem): number {
  return urgency(b) - urgency(a) || a.requestedAt.localeCompare(b.requestedAt) || a.id.localeCompare(b.id);
}

export async function liveQueue(airportId: string, arrivals: ArrivalsService, departures: DeparturesService): Promise<LiveBoard> {
  const [arrivalRows, takeoff] = await Promise.all([arrivals.list(airportId), departures.takeoffQueue(airportId)]);
  const landing = arrivalRows
    .filter(({ latestEntry }) => latestEntry.state === "landing_requested" || latestEntry.state === "holding")
    .sort(compareQueueItems);
  return { landing, takeoff: takeoff.sort(compareQueueItems) };
}
