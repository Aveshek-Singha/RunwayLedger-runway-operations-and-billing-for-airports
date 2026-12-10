import type { Airport, AirportMember, AirportRole } from "@runwayledger/contracts";
import type { Prisma } from "../generated/prisma/client";

/** The columns of an Airport the API returns. */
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

export function toAirportMember(user: { id: string; name: string; email: string }, role: AirportRole): AirportMember {
  return { userId: user.id, name: user.name, email: user.email, role };
}
