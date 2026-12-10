import { Injectable, NotFoundException } from "@nestjs/common";
import type { AddExchangeRateInput, ExchangeRate } from "@runwayledger/contracts";
import { recordAuditEntry } from "../audit/audit-log";
import type { ExchangeRate as ExchangeRateRow } from "../generated/prisma/client";
import { TenantDatabase } from "../tenancy";

function snapshot(row: ExchangeRateRow): ExchangeRate {
  return {
    id: row.id,
    effectiveDate: row.effectiveDate.toISOString().slice(0, 10),
    bdtPerUsd: row.bdtPerUsd,
    recordedAt: row.recordedAt.toISOString(),
  };
}

@Injectable()
export class ExchangeRatesService {
  constructor(private readonly database: TenantDatabase) {}

  getAt(airportId: string, date: string): Promise<ExchangeRate> {
    return this.database.run(airportId, async (tx) => {
      const row = await tx.exchangeRate.findFirst({
        where: { airportId, effectiveDate: { lte: new Date(date) } },
        orderBy: [{ effectiveDate: "desc" }, { sequence: "desc" }],
      });
      if (!row) throw new NotFoundException(`No Exchange rate for ${date}`);
      return snapshot(row);
    });
  }

  add(airportId: string, actorId: string, input: AddExchangeRateInput): Promise<ExchangeRate> {
    return this.database.run(airportId, async (tx) => {
      // Serialize corrections at this Airport so each audit entry names the rate it replaced.
      const [airport] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM airports WHERE id = ${airportId} FOR NO KEY UPDATE
      `;
      if (!airport) throw new NotFoundException("Airport not found");

      const effectiveDate = new Date(input.effectiveDate);
      const previous = await tx.exchangeRate.findFirst({
        where: { airportId, effectiveDate },
        orderBy: { sequence: "desc" },
      });
      const row = await tx.exchangeRate.create({
        data: { airportId, effectiveDate, bdtPerUsd: input.bdtPerUsd, recordedAt: new Date() },
      });
      const after = snapshot(row);
      await recordAuditEntry(tx, {
        airportId, actorId, action: previous ? "change" : "create", occurredAt: row.recordedAt,
        resourceType: "exchange_rate", resourceId: row.id, before: previous ? snapshot(previous) : null, after,
      });
      return after;
    });
  }
}
