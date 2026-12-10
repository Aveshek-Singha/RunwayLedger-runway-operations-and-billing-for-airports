import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import {
  type AddAirportAdminInput,
  type Airport,
  type AirportMember,
  type CreateAirportInput,
  SUPER_ADMIN_ROLE,
} from "@runwayledger/contracts";
import { type Auth, AuthService } from "../auth";
import { Prisma } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";

export const airportFields = {
  id: true,
  name: true,
  icaoCode: true,
  iataCode: true,
  timezone: true,
  baseCurrency: true,
  vatRateBasisPoints: true,
  createdAt: true,
} satisfies Prisma.OrganizationSelect;

type AirportRow = Prisma.OrganizationGetPayload<{ select: typeof airportFields }>;

export function toAirport(row: AirportRow): Airport {
  return { ...row, createdAt: row.createdAt.toISOString() };
}

/**
 * Super Admin work on Airports. It runs outside any one Airport (system role, ADR-0002), so it
 * uses the owner connection, not the tenant one.
 */
@Injectable()
export class AirportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService<Auth>,
  ) {}

  async create(input: CreateAirportInput): Promise<Airport> {
    try {
      const row = await this.prisma.organization.create({
        data: { ...input, slug: input.icaoCode.toLowerCase() },
        select: airportFields,
      });
      return toAirport(row);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("An Airport with this ICAO or IATA code already exists");
      }
      throw error;
    }
  }

  async list(): Promise<Airport[]> {
    const rows = await this.prisma.organization.findMany({ select: airportFields, orderBy: { name: "asc" } });
    return rows.map(toAirport);
  }

  /**
   * Makes a user an Airport Admin of one Airport. A new email creates the user with the given
   * password; an existing user is added as they are. Super Admins are never Airport members.
   */
  async addAdmin(airportId: string, input: AddAirportAdminInput): Promise<AirportMember> {
    const airport = await this.prisma.organization.findUnique({ where: { id: airportId }, select: { id: true } });
    if (!airport) throw new NotFoundException("Airport not found");

    let user = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (user?.role === SUPER_ADMIN_ROLE) {
      throw new ConflictException("A Super Admin cannot also hold an Airport role");
    }
    if (!user) {
      if (!input.password) throw new BadRequestException("A new user needs a password");
      const created = await this.auth.api.createUser({
        body: { name: input.name, email: input.email, password: input.password, role: "user" },
      });
      user = await this.prisma.user.findUniqueOrThrow({ where: { id: created.user.id } });
    }

    const existing = await this.prisma.member.findUnique({
      where: { organizationId_userId: { organizationId: airportId, userId: user.id } },
    });
    if (existing) throw new ConflictException("This user is already a member of the Airport");

    await this.auth.api.addMember({ body: { userId: user.id, organizationId: airportId, role: "airport_admin" } });
    return { userId: user.id, name: user.name, email: user.email, role: "airport_admin" };
  }
}
