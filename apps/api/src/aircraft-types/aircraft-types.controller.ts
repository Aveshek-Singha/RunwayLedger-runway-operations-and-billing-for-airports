import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import {
  type AircraftType,
  type AuditEntry,
  type ChangeAircraftTypeInput,
  changeAircraftTypeSchema,
  type CreateAircraftTypeInput,
  createAircraftTypeSchema,
} from "@runwayledger/contracts";
import { AuditActorId } from "../audit/audit-log";
import { SuperAdminOnly } from "../auth";
import { ZodBody } from "../common/zod-body.pipe";
import { AircraftTypesService } from "./aircraft-types.service";

@Controller("aircraft-types")
export class AircraftTypesController {
  constructor(private readonly aircraftTypes: AircraftTypesService) {}

  @Get()
  list(): Promise<AircraftType[]> {
    return this.aircraftTypes.list();
  }

  @SuperAdminOnly()
  @Get("audit-log")
  auditLog(): Promise<AuditEntry[]> {
    return this.aircraftTypes.auditLog();
  }

  @Get(":id")
  get(@Param("id") id: string): Promise<AircraftType> {
    return this.aircraftTypes.get(id);
  }

  @SuperAdminOnly()
  @Post()
  create(
    @AuditActorId() actorId: string,
    @Body(new ZodBody(createAircraftTypeSchema)) input: CreateAircraftTypeInput,
  ): Promise<AircraftType> {
    return this.aircraftTypes.create(actorId, input);
  }

  @SuperAdminOnly()
  @Patch(":id")
  change(
    @Param("id") id: string,
    @AuditActorId() actorId: string,
    @Body(new ZodBody(changeAircraftTypeSchema)) input: ChangeAircraftTypeInput,
  ): Promise<AircraftType> {
    return this.aircraftTypes.change(id, actorId, input);
  }
}
