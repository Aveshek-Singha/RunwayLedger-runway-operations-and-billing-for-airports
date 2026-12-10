import { Module } from "@nestjs/common";
import { ConfigurationClock } from "../runway-configuration/configuration-clock";
import { ArrivalsController } from "./arrivals.controller";
import { ArrivalsService } from "./arrivals.service";
import { LiveBoardSocket } from "./live-board-socket";
import { LiveBoardController } from "./live-board.controller";

@Module({
  controllers: [ArrivalsController, LiveBoardController],
  providers: [ArrivalsService, ConfigurationClock, LiveBoardSocket],
})
export class ArrivalsModule {}
