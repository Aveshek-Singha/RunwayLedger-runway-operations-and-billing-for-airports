import { Controller, Get } from "@nestjs/common";
import { type Arrival, type LiveBoard, LIVE_BOARD_ROLES } from "@runwayledger/contracts";
import { RequireAirportRoles } from "../airports/airport-role.guard";
import { type ActiveAirport, AirportScoped, CurrentAirport } from "../tenancy";
import { ArrivalsService } from "./arrivals.service";

function urgency(arrival: Arrival): number {
  if (arrival.emergency) return 2;
  return arrival.priority ? 1 : 0;
}

@RequireAirportRoles(...LIVE_BOARD_ROLES)
@AirportScoped()
@Controller("airports/:airportId/live-board")
export class LiveBoardController {
  constructor(private readonly arrivals: ArrivalsService) {}

  @Get()
  async get(@CurrentAirport() airport: ActiveAirport): Promise<LiveBoard> {
    const arrivals = await this.arrivals.list(airport.id);
    const landing = arrivals
      .filter(({ latestEntry }) => latestEntry.state === "landing_requested" || latestEntry.state === "holding")
      .sort((a, b) => urgency(b) - urgency(a) || a.requestedAt.localeCompare(b.requestedAt) || a.id.localeCompare(b.id));
    return { landing, takeoff: [] };
  }
}
