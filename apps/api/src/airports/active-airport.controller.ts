import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from "@nestjs/common";
import {
  type AddAirportMemberInput,
  type Airport,
  type AirportMember,
  addAirportMemberSchema,
  AIRPORT_ADMIN_ROLE,
  type ChangeAirportMemberRoleInput,
  changeAirportMemberRoleSchema,
} from "@runwayledger/contracts";
import { ZodBody } from "../common/zod-body.pipe";
import { type ActiveAirport, AirportScoped, CurrentAirport } from "../tenancy";
import { RequireAirportRoles } from "./airport-role.guard";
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

  @RequireAirportRoles(AIRPORT_ADMIN_ROLE)
  @Post("members")
  addMember(
    @CurrentAirport() airport: ActiveAirport,
    @Body(new ZodBody(addAirportMemberSchema)) input: AddAirportMemberInput,
  ): Promise<AirportMember> {
    return this.airports.addMember(airport, input);
  }

  @RequireAirportRoles(AIRPORT_ADMIN_ROLE)
  @Patch("members/:userId")
  changeMemberRole(
    @CurrentAirport() airport: ActiveAirport,
    @Param("userId") userId: string,
    @Body(new ZodBody(changeAirportMemberRoleSchema)) input: ChangeAirportMemberRoleInput,
  ): Promise<AirportMember> {
    return this.airports.changeMemberRole(airport, userId, input.role);
  }

  @RequireAirportRoles(AIRPORT_ADMIN_ROLE)
  @Delete("members/:userId")
  @HttpCode(204)
  removeMember(@CurrentAirport() airport: ActiveAirport, @Param("userId") userId: string): Promise<void> {
    return this.airports.removeMember(airport, userId);
  }
}
