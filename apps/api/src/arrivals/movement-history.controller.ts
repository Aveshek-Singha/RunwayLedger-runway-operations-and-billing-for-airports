import { Body, Controller, Get, HttpCode, Param, Post } from "@nestjs/common";
import {
  type CorrectMovementInput, correctMovementSchema, type MovementHistoryView, type MovementSummary,
} from "@runwayledger/contracts";
import { RequireAirportRoles } from "../airports/airport-role.guard";
import { AuditActorId } from "../audit/audit-log";
import { ZodBody } from "../common/zod-body.pipe";
import { type ActiveAirport, AirportScoped, CurrentAirport } from "../tenancy";
import { MovementHistoryService } from "./movement-history.service";

@AirportScoped()
@Controller("airports/:airportId/movements")
export class MovementHistoryController {
  constructor(private readonly movements: MovementHistoryService) {}

  @Get()
  @RequireAirportRoles("airport_admin", "atc", "finance", "management")
  list(@CurrentAirport() airport: ActiveAirport): Promise<MovementSummary[]> {
    return this.movements.list(airport.id);
  }

  @Get(":movementId/history")
  @RequireAirportRoles("airport_admin", "atc", "finance", "management")
  history(
    @CurrentAirport() airport: ActiveAirport,
    @Param("movementId") movementId: string,
  ): Promise<MovementHistoryView> {
    return this.movements.history(airport.id, movementId);
  }

  @Post(":movementId/corrections")
  @HttpCode(200)
  @RequireAirportRoles("atc")
  correct(
    @CurrentAirport() airport: ActiveAirport,
    @Param("movementId") movementId: string,
    @AuditActorId() actorId: string,
    @Body(new ZodBody(correctMovementSchema)) input: CorrectMovementInput,
  ): Promise<MovementHistoryView> {
    return this.movements.correct(airport.id, movementId, actorId, input);
  }
}
