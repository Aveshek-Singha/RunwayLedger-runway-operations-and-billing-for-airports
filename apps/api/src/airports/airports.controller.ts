import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import {
  type AddAirportAdminInput,
  type Airport,
  type AirportMember,
  addAirportAdminSchema,
  type CreateAirportInput,
  createAirportSchema,
} from "@runwayledger/contracts";
import { SuperAdminOnly } from "../auth";
import { ZodBody } from "../common/zod-body.pipe";
import { AirportsService } from "./airports.service";

@Controller("airports")
export class AirportsController {
  constructor(private readonly airports: AirportsService) {}

  @SuperAdminOnly()
  @Post()
  create(@Body(new ZodBody(createAirportSchema)) input: CreateAirportInput): Promise<Airport> {
    return this.airports.create(input);
  }

  @SuperAdminOnly()
  @Get()
  list(): Promise<Airport[]> {
    return this.airports.list();
  }

  @SuperAdminOnly()
  @Post(":airportId/admins")
  addAdmin(
    @Param("airportId") airportId: string,
    @Body(new ZodBody(addAirportAdminSchema)) input: AddAirportAdminInput,
  ): Promise<AirportMember> {
    return this.airports.addAdmin(airportId, input);
  }
}
