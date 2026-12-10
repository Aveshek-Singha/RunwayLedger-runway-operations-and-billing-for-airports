import { Module } from "@nestjs/common";
import { ActiveAirportController } from "./active-airport.controller";
import { AirportsController } from "./airports.controller";
import { AirportsService } from "./airports.service";

@Module({
  controllers: [AirportsController, ActiveAirportController],
  providers: [AirportsService],
})
export class AirportsModule {}
