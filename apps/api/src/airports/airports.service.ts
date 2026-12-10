import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import {
  type AddAirportAdminInput,
  type AddAirportMemberInput,
  AIRPORT_ADMIN_ROLE,
  type Airport,
  type AirportMember,
  type AirportRole,
  type CreateAirportInput,
  isAirportRole,
  SUPER_ADMIN_ROLE,
} from "@runwayledger/contracts";
import { type Auth, AuthService } from "../auth";
import { Prisma } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { type ActiveAirport, TenantDatabase } from "../tenancy";
import { airportFields, toAirport, toAirportMember } from "./airport-rows";

@Injectable()
export class AirportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly airportDatabase: TenantDatabase,
    private readonly auth: AuthService<Auth>,
  ) {}

  // Super Admin work runs outside any one Airport (a system role, ADR-0002), so it uses the owner
  // connection. Everything an Airport's own users do goes through airportDatabase (ADR-0006).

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

    const user = await this.findOrCreateAirportUser(input);
    const existing = await this.prisma.member.findUnique({
      where: { organizationId_userId: { organizationId: airportId, userId: user.id } },
    });
    if (existing) throw new ConflictException("This user is already a member of the Airport");

    await this.auth.api.addMember({ body: { userId: user.id, organizationId: airportId, role: AIRPORT_ADMIN_ROLE } });
    return toAirportMember(user, AIRPORT_ADMIN_ROLE);
  }

  /** The active Airport's own details. */
  get(airport: ActiveAirport): Promise<Airport> {
    return this.airportDatabase.run(airport.id, async (tx) => {
      const row = await tx.organization.findFirst({ select: airportFields });
      if (!row) throw new NotFoundException("Airport not found");
      return toAirport(row);
    });
  }

  /** The active Airport's members, oldest first. */
  members(airport: ActiveAirport): Promise<AirportMember[]> {
    return this.airportDatabase.run(airport.id, async (tx) => {
      const members = await tx.member.findMany({
        select: { role: true, user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: "asc" },
      });
      return members.flatMap((m) => (isAirportRole(m.role) ? [toAirportMember(m.user, m.role)] : []));
    });
  }

  async addMember(airport: ActiveAirport, input: AddAirportMemberInput): Promise<AirportMember> {
    const user = await this.findOrCreateAirportUser(input);
    const result = await this.airportDatabase.run(airport.id, (tx) =>
      tx.member.createMany({
        data: { organizationId: airport.id, userId: user.id, role: input.role },
        skipDuplicates: true,
      }),
    );
    if (result.count === 0) throw new ConflictException("This user is already a member of the Airport");
    return toAirportMember(user, input.role);
  }

  async changeMemberRole(airport: ActiveAirport, userId: string, role: AirportRole): Promise<AirportMember> {
    try {
      const member = await this.airportDatabase.run(airport.id, (tx) =>
        tx.member.update({
          where: { organizationId_userId: { organizationId: airport.id, userId } },
          data: { role },
          select: { user: { select: { id: true, name: true, email: true } } },
        }),
      );
      return toAirportMember(member.user, role);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
        throw new NotFoundException("Airport member not found");
      }
      throw error;
    }
  }

  async removeMember(airport: ActiveAirport, userId: string): Promise<void> {
    const result = await this.airportDatabase.run(airport.id, (tx) =>
      tx.member.deleteMany({ where: { organizationId: airport.id, userId } }),
    );
    if (result.count === 0) throw new NotFoundException("Airport member not found");
  }

  /** User accounts are global. Each caller assigns the Airport membership separately. */
  private async findOrCreateAirportUser(input: AddAirportAdminInput) {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (user?.role === SUPER_ADMIN_ROLE) {
      throw new ConflictException("A Super Admin cannot also hold an Airport role");
    }
    if (user) return user;
    if (!input.password) throw new BadRequestException("A new user needs a password");
    try {
      const created = await this.auth.api.createUser({
        body: { name: input.name, email: input.email, password: input.password, role: "user" },
      });
      return created.user;
    } catch (error) {
      // A concurrent request may have created the account after our lookup.
      const existing = await this.prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
      if (existing) throw new ConflictException("A user with this email now exists. Retry to add them to the Airport");
      throw error;
    }
  }
}
