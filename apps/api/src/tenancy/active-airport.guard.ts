import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { type AirportRole, isAirportRole } from "@runwayledger/contracts";
import type { SessionRequest } from "../auth";
import { TenantDatabase } from "./tenant-database";

/** The Airport a request works in, and the user's role there. */
export type ActiveAirport = { id: string; role: AirportRole };

type AirportRequest = SessionRequest & {
  params?: Record<string, string | undefined>;
  activeAirport?: ActiveAirport;
};

/**
 * The one place the API checks which Airport a request may touch (ADR-0006):
 * - the Airport is always the session's active one (Better Auth's set-active refuses non-members);
 * - the user must still be a member of it, read under that Airport's row-level security;
 * - a route that names an Airport (`:airportId`) must name the active one, or it is not found.
 * Row-level security in TenantDatabase is the second layer behind this check.
 */
@Injectable()
export class ActiveAirportGuard implements CanActivate {
  constructor(private readonly airportDatabase: TenantDatabase) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AirportRequest>();
    const session = request.session;
    if (!session) throw new UnauthorizedException();

    const airportId = session.session.activeOrganizationId;
    if (!airportId) throw new ForbiddenException("Choose an Airport to work in first");

    const membership = await this.airportDatabase.run(airportId, (tx) =>
      tx.member.findFirst({ where: { userId: session.user.id }, select: { role: true } }),
    );
    if (!membership || !isAirportRole(membership.role)) {
      throw new ForbiddenException("You are not a member of the active Airport");
    }

    const named = request.params?.airportId;
    if (named !== undefined && named !== airportId) throw new NotFoundException("Airport not found");

    request.activeAirport = { id: airportId, role: membership.role };
    return true;
  }
}

/** Marks a route or controller as working inside the session's active Airport. */
export const AirportScoped = () => UseGuards(ActiveAirportGuard);

/** The active Airport, for a route marked @AirportScoped(). */
export const CurrentAirport = createParamDecorator((_data: unknown, context: ExecutionContext): ActiveAirport => {
  const airport = context.switchToHttp().getRequest<AirportRequest>().activeAirport;
  if (!airport) throw new Error("@CurrentAirport() needs @AirportScoped() on the route");
  return airport;
});
