import { Module } from "@nestjs/common";
import { ConfigurationClock } from "../runway-configuration/configuration-clock";
import { ArrivalsController } from "./arrivals.controller";
import { ArrivalsService } from "./arrivals.service";

@Module({ controllers: [ArrivalsController], providers: [ArrivalsService, ConfigurationClock] })
export class ArrivalsModule {}
