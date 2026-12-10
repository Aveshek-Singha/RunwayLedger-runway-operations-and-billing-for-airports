import {
  applyDecorators,
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UseGuards,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { AirportRole } from "@runwayledger/contracts";
import type { ActiveAirport } from "../tenancy";

const allowedAirportRoles = Reflector.createDecorator<readonly AirportRole[]>();

@Injectable()
class AirportRoleGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride(allowedAirportRoles, [
      context.getHandler(),
      context.getClass(),
    ]);
    const { activeAirport } = context.switchToHttp().getRequest<{ activeAirport?: ActiveAirport }>();
    if (!activeAirport || !roles?.includes(activeAirport.role)) {
      throw new ForbiddenException("Your Airport role does not permit this action");
    }
    return true;
  }
}

/** Restricts an Airport-scoped controller's route to the specified Airport roles. */
export function RequireAirportRoles(...roles: AirportRole[]) {
  return applyDecorators(allowedAirportRoles(roles), UseGuards(AirportRoleGuard));
}
