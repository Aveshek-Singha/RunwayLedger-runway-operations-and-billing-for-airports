import { Controller, Get } from "@nestjs/common";
import { type LiveBoard, LIVE_BOARD_ROLES } from "@runwayledger/contracts";
import { RequireAirportRoles } from "../airports/airport-role.guard";
import { type ActiveAirport, AirportScoped, CurrentAirport } from "../tenancy";
import { ArrivalsService } from "./arrivals.service";
import { DeparturesService } from "./departures.service";

import { liveQueue } from "./live-queue";

@RequireAirportRoles(...LIVE_BOARD_ROLES)
@AirportScoped()
@Controller("airports/:airportId/live-board")
export class LiveBoardController {
  constructor(
    private readonly arrivals: ArrivalsService,
    private readonly departures: DeparturesService,
  ) {}

  @Get()
  get(@CurrentAirport() airport: ActiveAirport): Promise<LiveBoard> {
    return liveQueue(airport.id, this.arrivals, this.departures);
  }
}
