import { Controller, Get } from "@nestjs/common";
import type { Airport, AirportMember } from "@runwayledger/contracts";
import { type ActiveAirport, AirportScoped, CurrentAirport } from "../tenancy";
import { AirportsService } from "./airports.service";

/**
 * An Airport's own view of itself. ActiveAirportGuard has already refused any :airportId that is
 * not the session's active Airport, and the queries run under that Airport's row-level security.
 */
@AirportScoped()
@Controller("airports/:airportId")
export class ActiveAirportController {
  constructor(private readonly airports: AirportsService) {}

  @Get()
  get(@CurrentAirport() airport: ActiveAirport): Promise<Airport> {
    return this.airports.get(airport);
  }

  @Get("members")
  members(@CurrentAirport() airport: ActiveAirport): Promise<AirportMember[]> {
    return this.airports.members(airport);
  }
}
