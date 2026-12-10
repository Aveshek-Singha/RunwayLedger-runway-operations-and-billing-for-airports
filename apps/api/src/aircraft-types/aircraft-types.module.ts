import { Module } from "@nestjs/common";
import { AircraftTypesController } from "./aircraft-types.controller";
import { AircraftTypesService } from "./aircraft-types.service";

@Module({
  controllers: [AircraftTypesController],
  providers: [AircraftTypesService],
})
export class AircraftTypesModule {}
