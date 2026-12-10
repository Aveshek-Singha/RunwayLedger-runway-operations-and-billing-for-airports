import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import type { AirportRole } from "@runwayledger/contracts";
import { PrismaService } from "../prisma/prisma.service";

/** The Airport a request works in, and the user's role there. */
export type ActiveAirport = { id: string; role: AirportRole };

type SessionRequest = {
  session?: { user: { id: string }; session: { activeOrganizationId?: string | null } } | null;
  activeAirport?: ActiveAirport;
};

/**
 * The one place the API checks which Airport a request may touch. The Airport is always the
 * session's active one (set by Better Auth's set-active, which refuses non-members), and the user
 * must still be a member of it. Route parameters never choose the Airport: a route given another
 * Airport's ID simply finds nothing, because TenantDatabase runs it under that Airport's RLS.
 */
@Injectable()
export class ActiveAirportGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SessionRequest>();
    const session = request.session;
    if (!session) throw new UnauthorizedException();

    const airportId = session.session.activeOrganizationId;
    if (!airportId) throw new ForbiddenException("Choose an Airport to work in first");

    const membership = await this.prisma.member.findUnique({
      where: { organizationId_userId: { organizationId: airportId, userId: session.user.id } },
      select: { role: true },
    });
    if (!membership) throw new ForbiddenException("You are not a member of the active Airport");

    request.activeAirport = { id: airportId, role: membership.role as AirportRole };
    return true;
  }
}

/** Marks a route or controller as working inside the session's active Airport. */
export const AirportScoped = () => UseGuards(ActiveAirportGuard);

/** The active Airport, for a route marked @AirportScoped(). */
export const CurrentAirport = createParamDecorator((_data: unknown, context: ExecutionContext): ActiveAirport => {
  const airport = context.switchToHttp().getRequest<SessionRequest>().activeAirport;
  if (!airport) throw new Error("@CurrentAirport() needs @AirportScoped() on the route");
  return airport;
});
