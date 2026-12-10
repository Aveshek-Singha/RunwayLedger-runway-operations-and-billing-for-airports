import { Controller, Get } from "@nestjs/common";
import { type Arrival, type LiveBoard, LIVE_BOARD_ROLES } from "@runwayledger/contracts";
import { RequireAirportRoles } from "../airports/airport-role.guard";
import { type ActiveAirport, AirportScoped, CurrentAirport } from "../tenancy";
import { ArrivalsService } from "./arrivals.service";
import { DeparturesService } from "./departures.service";

type QueueItem = Pick<Arrival, "id" | "requestedAt" | "emergency" | "priority">;

function urgency(arrival: QueueItem): number {
  if (arrival.emergency) return 2;
  return arrival.priority ? 1 : 0;
}

function compareQueueItems(a: QueueItem, b: QueueItem): number {
  return urgency(b) - urgency(a) || a.requestedAt.localeCompare(b.requestedAt) || a.id.localeCompare(b.id);
}

@RequireAirportRoles(...LIVE_BOARD_ROLES)
@AirportScoped()
@Controller("airports/:airportId/live-board")
export class LiveBoardController {
  constructor(
    private readonly arrivals: ArrivalsService,
    private readonly departures: DeparturesService,
  ) {}

  @Get()
  async get(@CurrentAirport() airport: ActiveAirport): Promise<LiveBoard> {
    const [arrivals, takeoff] = await Promise.all([
      this.arrivals.list(airport.id), this.departures.takeoffQueue(airport.id),
    ]);
    const landing = arrivals
      .filter(({ latestEntry }) => latestEntry.state === "landing_requested" || latestEntry.state === "holding")
      .sort(compareQueueItems);
    return { landing, takeoff: takeoff.sort(compareQueueItems) };
  }
}
