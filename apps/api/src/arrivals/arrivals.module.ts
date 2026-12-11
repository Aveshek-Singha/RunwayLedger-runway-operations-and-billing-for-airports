import { Module } from "@nestjs/common";
import { InvoicesModule } from "../invoices/invoices.module";
import { ConfigurationClock } from "../runway-configuration/configuration-clock";
import { ArrivalsController } from "./arrivals.controller";
import { ArrivalsService } from "./arrivals.service";
import { DeparturesController } from "./departures.controller";
import { DeparturesService } from "./departures.service";
import { LiveBoardSocket } from "./live-board-socket";
import { LiveBoardController } from "./live-board.controller";
import { MovementHistoryController } from "./movement-history.controller";
import { MovementHistoryService } from "./movement-history.service";

@Module({
  imports: [InvoicesModule],
  controllers: [ArrivalsController, DeparturesController, LiveBoardController, MovementHistoryController],
  providers: [ArrivalsService, DeparturesService, MovementHistoryService, ConfigurationClock, LiveBoardSocket],
  exports: [ArrivalsService, DeparturesService],
})
export class ArrivalsModule {}
