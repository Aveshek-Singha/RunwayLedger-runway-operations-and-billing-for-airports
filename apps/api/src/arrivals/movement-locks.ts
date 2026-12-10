import { NotFoundException } from "@nestjs/common";
import type { TenantTransaction } from "../tenancy";

export async function lockAirport(tx: TenantTransaction, airportId: string) {
  // Registry and operating-hours changes also lock the Airport.
  const [airport] = await tx.$queryRaw<{ timezone: string }[]>`
    SELECT timezone FROM airports WHERE id = ${airportId} FOR NO KEY UPDATE
  `;
  if (!airport) throw new NotFoundException("Airport not found");
  return airport;
}
