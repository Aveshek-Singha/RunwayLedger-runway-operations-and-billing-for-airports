import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import {
  type ChangeTariffVersionInput, type CreateTariffVersionInput, type TariffVersion, tariffRulesSchema,
} from "@runwayledger/contracts";
import { recordAuditEntry } from "../audit/audit-log";
import type { TariffVersion as TariffRow } from "../generated/prisma/client";
import type { TariffRule } from "../pricing/pricing-engine";
import { findTariffVersion } from "../pricing/tariff-version";
import { TenantDatabase, type TenantTransaction } from "../tenancy";

const day = (date: Date) => date.toISOString().slice(0, 10);

// Encode the Airport's calendar date as a UTC date label for the pricing engine's window comparison.
function airportDate(at: Date, timeZone: string): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "numeric", day: "numeric", era: "short",
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value;
  const year = Number(part("year"));
  const date = new Date(0);
  date.setUTCFullYear(part("era") === "BC" ? 1 - year : year, Number(part("month")) - 1, Number(part("day")));
  return date;
}

function snapshot(row: TariffRow, effectiveTo: Date | null): TariffVersion {
  const rules = tariffRulesSchema.parse(row.rules) satisfies readonly TariffRule[];
  return {
    id: row.id,
    effectiveFrom: day(row.effectiveFrom),
    effectiveTo: effectiveTo && day(effectiveTo),
    approvedById: row.approvedById,
    approvedByName: row.approvedByName,
    rules,
    baseCurrency: "BDT",
    usedAt: row.usedAt?.toISOString() ?? null,
  };
}

function windows(rows: TariffRow[]) {
  return rows.map((row, index) => ({
    row, effectiveFrom: row.effectiveFrom, effectiveTo: rows[index + 1]?.effectiveFrom ?? null,
  }));
}

@Injectable()
export class TariffsService {
  constructor(private readonly database: TenantDatabase) {}

  list(airportId: string): Promise<TariffVersion[]> {
    return this.database.run(airportId, async (tx) =>
      windows(await this.timeline(tx, airportId)).reverse().map(({ row, effectiveTo }) => snapshot(row, effectiveTo)),
    );
  }

  getAt(airportId: string, at: string): Promise<TariffVersion> {
    return this.database.run(airportId, async (tx) => {
      const airport = await tx.organization.findUnique({ where: { id: airportId }, select: { timezone: true } });
      if (!airport) throw new NotFoundException("Airport not found");
      const version = findTariffVersion(
        windows(await this.timeline(tx, airportId)),
        airportDate(new Date(at), airport.timezone),
      );
      if (!version) throw new NotFoundException("No Tariff version was in force at that time");
      return snapshot(version.row, version.effectiveTo);
    });
  }

  create(airportId: string, actorId: string, input: CreateTariffVersionInput): Promise<TariffVersion> {
    return this.database.run(airportId, async (tx) => {
      await this.lockBdtAirport(tx, airportId);
      const previous = await tx.tariffVersion.findFirst({ where: { airportId }, orderBy: { effectiveFrom: "desc" } });
      const effectiveFrom = new Date(input.effectiveFrom);
      if (previous && effectiveFrom <= previous.effectiveFrom) {
        throw new ConflictException("The new Tariff version must start after the latest effective date");
      }
      const approvedByName = await this.approver(tx, airportId, input.approvedById);
      const next = await tx.tariffVersion.create({
        data: {
          airportId, effectiveFrom, approvedById: input.approvedById, approvedByName, rules: input.rules,
        },
      });
      const after = snapshot(next, null);
      const occurredAt = new Date();
      if (previous) {
        await recordAuditEntry(tx, {
          airportId, actorId, occurredAt, action: "change", resourceType: "tariff_version", resourceId: previous.id,
          before: snapshot(previous, null), after: snapshot(previous, effectiveFrom),
        });
      }
      await recordAuditEntry(tx, {
        airportId, actorId, occurredAt, action: "create", resourceType: "tariff_version", resourceId: next.id,
        before: null, after,
      });
      return after;
    });
  }

  change(airportId: string, id: string, actorId: string, input: ChangeTariffVersionInput): Promise<TariffVersion> {
    return this.database.run(airportId, async (tx) => {
      await this.lockBdtAirport(tx, airportId);
      const version = windows(await this.timeline(tx, airportId)).find(({ row }) => row.id === id);
      if (!version) throw new NotFoundException("Tariff version not found");
      const { row, effectiveTo } = version;
      if (row.usedAt) throw new ConflictException("This Tariff version is locked because it has priced a Movement");
      const [usage] = await tx.$queryRaw<{ usedAt: Date | null }[]>`
        SELECT used_at AS "usedAt" FROM tariff_versions WHERE id = ${id} AND airport_id = ${airportId} FOR UPDATE
      `;
      if (usage?.usedAt) throw new ConflictException("This Tariff version is locked because it has priced a Movement");
      const approvedByName = await this.approver(tx, airportId, input.approvedById);
      const before = snapshot(row, effectiveTo);
      const updated = await tx.tariffVersion.update({
        where: { id, airportId },
        data: { ...input, approvedByName },
      });
      const after = snapshot(updated, effectiveTo);
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        await recordAuditEntry(tx, {
          airportId, actorId, occurredAt: new Date(), action: "change", resourceType: "tariff_version",
          resourceId: id, before, after,
        });
      }
      return after;
    });
  }

  private timeline(tx: TenantTransaction, airportId: string) {
    return tx.tariffVersion.findMany({ where: { airportId }, orderBy: { effectiveFrom: "asc" } });
  }

  private async lockBdtAirport(tx: TenantTransaction, airportId: string) {
    const [airport] = await tx.$queryRaw<{ baseCurrency: string }[]>`
      SELECT base_currency AS "baseCurrency" FROM airports WHERE id = ${airportId} FOR NO KEY UPDATE
    `;
    if (!airport) throw new NotFoundException("Airport not found");
    if (airport.baseCurrency !== "BDT") throw new BadRequestException("Tariff versions require a BDT Airport");
  }

  private async approver(tx: TenantTransaction, airportId: string, userId: string) {
    const member = await tx.member.findUnique({
      where: { organizationId_userId: { organizationId: airportId, userId } },
      select: { user: { select: { name: true } } },
    });
    if (!member) throw new BadRequestException("Choose an approver who belongs to the Airport");
    return member.user.name;
  }
}
