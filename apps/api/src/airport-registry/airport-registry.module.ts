import { Module } from "@nestjs/common";
import { AirportRegistryController } from "./airport-registry.controller";
import { AirportRegistryService } from "./airport-registry.service";

@Module({ controllers: [AirportRegistryController], providers: [AirportRegistryService] })
export class AirportRegistryModule {}
