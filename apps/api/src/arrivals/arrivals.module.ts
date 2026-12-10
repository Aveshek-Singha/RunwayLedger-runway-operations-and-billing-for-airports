import { Module } from "@nestjs/common";
import { ConfigurationClock } from "../runway-configuration/configuration-clock";
import { ArrivalsController } from "./arrivals.controller";
import { ArrivalsService } from "./arrivals.service";
import { DeparturesController } from "./departures.controller";
import { DeparturesService } from "./departures.service";
import { LiveBoardSocket } from "./live-board-socket";
import { LiveBoardController } from "./live-board.controller";

@Module({
  controllers: [ArrivalsController, DeparturesController, LiveBoardController],
  providers: [ArrivalsService, DeparturesService, ConfigurationClock, LiveBoardSocket],
})
export class ArrivalsModule {}
