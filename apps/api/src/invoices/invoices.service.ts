import { randomUUID } from "node:crypto";
import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import {
  type AddInvoiceLineInput, type DraftInvoice, type InvoiceListQuery, type InvoiceManualLine, type InvoicePricing,
  invoicePricingSchema, tariffRulesSchema,
} from "@runwayledger/contracts";
import type { Prisma } from "../generated/prisma/client";
import { correctedMovementMeasures, movementHistory } from "../arrivals/movement-details";
import { lockAirport } from "../arrivals/movement-locks";
import { parkedEntries } from "../arrivals/stand-time";
import { priceMovement } from "../pricing/pricing-engine";
import { TenantDatabase, type TenantTransaction } from "../tenancy";
import { invoiceTotals, manualLinesSchema } from "./invoice-totals";
import { renderInvoicePdf, type IssuedInvoicePdf } from "./invoice-pdf";

const invoiceListInclude = {
  movement: {
    select: {
      flightNumber: true, direction: true,
      operator: { select: { id: true, name: true } },
      airport: { select: { timezone: true } },
    },
  },
} satisfies Prisma.InvoiceInclude;

type InvoiceListRow = Prisma.InvoiceGetPayload<{ include: typeof invoiceListInclude }>;
type InvoiceForPricing = Prisma.InvoiceGetPayload<{
  include: { movement: { include: { entries: typeof movementHistory } } };
}>;

@Injectable()
export class InvoicesService {
  constructor(private readonly database: TenantDatabase) {}

  pricePending(airportId: string, id: string): Promise<boolean> {
    return this.price(airportId, id, false);
  }

  async reprice(airportId: string, id: string): Promise<void> {
    if (!await this.price(airportId, id, true)) {
      throw new ConflictException("No Exchange rate covers the Airport's current date");
    }
  }

  private price(airportId: string, id: string, reprice: boolean): Promise<boolean> {
    return this.database.run(airportId, async (tx) => {
      const { timezone } = await lockAirport(tx, airportId);
      const invoice = await tx.invoice.findUnique({
        where: { airportId_id: { airportId, id } },
        include: { movement: { include: { entries: movementHistory } } },
      });
      if (!invoice) {
        if (reprice) throw new NotFoundException("Invoice not found at this Airport");
        return true;
      }
      if (invoice.invoiceNumber !== null) {
        if (!reprice) return true;
        throw new ConflictException("Issued Invoices are immutable");
      }
      if (!reprice && invoice.tariffVersionId) return true;
      if (reprice && !invoice.tariffVersionId) throw new ConflictException("Invoice is pending pricing");
      const tariff = await tx.tariffVersion.findFirst({
        where: invoice.tariffVersionId
          ? { airportId, id: invoice.tariffVersionId }
          : { airportId, effectiveFrom: { lte: airportDay(invoice.happenedAt, timezone) } },
        orderBy: { effectiveFrom: "desc" },
      });
      if (!tariff) return false;

      const now = new Date();
      const rate = invoice.currency === "USD" ? await tx.exchangeRate.findFirst({
        where: { airportId, effectiveDate: { lte: airportDay(now, timezone) } },
        orderBy: [{ effectiveDate: "desc" }, { sequence: "desc" }],
      }) : null;
      if (invoice.currency === "USD" && !rate) return false;

      const pricing = await this.calculatePricing(tx, airportId, invoice, timezone, tariff.rules, rate?.bdtPerUsd ?? null);
      invoiceTotals(
        { ...invoice, bdtPerUsd: rate?.bdtPerUsd ?? null },
        pricing,
        manualLinesSchema.parse(invoice.manualLines),
        timezone,
      );
      await tx.invoice.update({
        where: { airportId_id: { airportId, id } },
        data: { tariffVersionId: tariff.id, bdtPerUsd: rate?.bdtPerUsd ?? null, pricing },
      });
      if (!tariff.usedAt) {
        await tx.tariffVersion.update({ where: { airportId_id: { airportId, id: tariff.id } }, data: { usedAt: now } });
      }
      return true;
    });
  }

  addLine(airportId: string, id: string, actorId: string, input: AddInvoiceLineInput) {
    const line = { ...input, id: randomUUID(), actorId, recordedAt: new Date().toISOString() };
    return this.changeManualLines(airportId, id, (lines) => [...lines, line]).then(() => ({ id: line.id }));
  }

  removeLine(airportId: string, id: string, lineId: string, actorId: string, reason: string) {
    return this.changeManualLines(airportId, id, (lines) => {
      if (!lines.some((line) => line.id === lineId && !line.removed)) {
        throw new NotFoundException("Active manual line not found");
      }
      const removed = { actorId, reason, recordedAt: new Date().toISOString() };
      return lines.map((line) => line.id === lineId ? { ...line, removed } : line);
    }).then(() => ({ id: lineId }));
  }

  private changeManualLines(airportId: string, id: string, change: (lines: InvoiceManualLine[]) => InvoiceManualLine[]) {
    return this.database.run(airportId, async (tx) => {
      const { timezone } = await lockAirport(tx, airportId);
      const where = { airportId_id: { airportId, id } };
      const invoice = await tx.invoice.findUnique({ where });
      if (!invoice) throw new NotFoundException("Invoice not found at this Airport");
      if (invoice.invoiceNumber !== null) throw new ConflictException("Issued Invoices are immutable");
      if (!invoice.pricing) throw new ConflictException("Invoice is pending pricing");
      const manualLines = change(manualLinesSchema.parse(invoice.manualLines));
      try {
        invoiceTotals(invoice, invoicePricingSchema.parse(invoice.pricing), manualLines, timezone);
      } catch (error) {
        if (error instanceof RangeError) throw new BadRequestException(error.message);
        throw error;
      }
      await tx.invoice.update({ where, data: { manualLines } });
    });
  }

  issue(airportId: string, id: string, actorId: string): Promise<DraftInvoice> {
    return this.database.run(airportId, async (tx) => {
      const { timezone } = await lockAirport(tx, airportId);
      const where = { airportId_id: { airportId, id } };
      const invoice = await tx.invoice.findUnique({
        where,
        include: { movement: { include: { entries: movementHistory } } },
      });
      if (!invoice) throw new NotFoundException("Invoice not found at this Airport");
      if (invoice.invoiceNumber !== null) throw new ConflictException("Issued Invoices are immutable");

      const now = new Date();
      const issueDate = airportDay(now, timezone);
      const rate = invoice.currency === "USD" ? await tx.exchangeRate.findFirst({
        where: { airportId, effectiveDate: { lte: issueDate } },
        orderBy: [{ effectiveDate: "desc" }, { sequence: "desc" }],
      }) : null;
      if (invoice.currency === "USD" && !rate) {
        throw new ConflictException(`No Exchange rate covers issue date ${issueDate.toISOString().slice(0, 10)}`);
      }
      if (!invoice.tariffVersionId || !invoice.pricing) throw new ConflictException("Invoice is pending pricing");

      const tariff = await tx.tariffVersion.findUnique({
        where: { airportId_id: { airportId, id: invoice.tariffVersionId } },
      });
      if (!tariff) throw new ConflictException("Invoice Tariff version is unavailable");
      const pricing = await this.calculatePricing(tx, airportId, invoice, timezone, tariff.rules, rate?.bdtPerUsd ?? null);
      const manualLines = manualLinesSchema.parse(invoice.manualLines);
      invoiceTotals({ ...invoice, bdtPerUsd: rate?.bdtPerUsd ?? null }, pricing, manualLines, timezone);
      const actor = await tx.user.findUniqueOrThrow({ where: { id: actorId }, select: { name: true } });
      const previousNumber = await tx.invoice.findFirst({
        where: { airportId, invoiceNumber: { not: null } },
        orderBy: { invoiceNumber: "desc" },
        select: { invoiceNumber: true },
      });
      const invoiceNumber = (previousNumber?.invoiceNumber ?? 0) + 1;
      await tx.invoice.update({
        where,
        data: {
          invoiceNumber, issuedAt: now, issuedById: actorId, issuedByName: actor.name,
          bdtPerUsd: rate?.bdtPerUsd ?? null, exchangeRateEffectiveDate: rate?.effectiveDate ?? null,
          pricing,
        },
      });
      const issued = await tx.invoice.findUniqueOrThrow({ where, include: invoiceListInclude });
      return this.listItem(issued);
    });
  }

  async pdf(airportId: string, id: string): Promise<{ fileName: string; bytes: Buffer }> {
    const invoice = await this.database.run(airportId, async (tx): Promise<IssuedInvoicePdf> => {
      const row = await tx.invoice.findUnique({
        where: { airportId_id: { airportId, id } },
        include: {
          movement: {
            select: {
              flightNumber: true, direction: true,
              operator: { select: { name: true } },
              airport: { select: { name: true, icaoCode: true, iataCode: true, timezone: true } },
            },
          },
        },
      });
      if (!row) throw new NotFoundException("Invoice not found at this Airport");
      if (row.invoiceNumber === null || !row.issuedAt || !row.pricing) {
        throw new ConflictException("Only issued Invoices can be downloaded");
      }
      const totals = invoiceTotals(
        row,
        invoicePricingSchema.parse(row.pricing),
        manualLinesSchema.parse(row.manualLines),
        row.movement.airport.timezone,
      );
      if (!totals.pricing) throw new ConflictException("Issued Invoice pricing is unavailable");
      return {
        invoiceNumber: row.invoiceNumber, issuedAt: row.issuedAt.toISOString(), happenedAt: row.happenedAt.toISOString(),
        currency: row.currency, bdtPerUsd: row.bdtPerUsd,
        exchangeRateEffectiveDate: row.exchangeRateEffectiveDate?.toISOString().slice(0, 10) ?? null,
        pricing: totals.pricing, manualLines: totals.manualLines,
        airportName: row.movement.airport.name, icaoCode: row.movement.airport.icaoCode,
        iataCode: row.movement.airport.iataCode, operatorName: row.movement.operator.name,
        flightNumber: row.movement.flightNumber, direction: row.movement.direction,
        timeZone: row.movement.airport.timezone, vatRateBasisPoints: row.vatRateBasisPoints,
      };
    });
    return { fileName: `invoice-${invoice.invoiceNumber}.pdf`, bytes: await renderInvoicePdf(invoice) };
  }

  list(airportId: string, filters: InvoiceListQuery = {}): Promise<DraftInvoice[]> {
    return this.database.run(airportId, async (tx) => {
      const airport = await tx.organization.findUnique({ where: { id: airportId }, select: { timezone: true } });
      if (!airport) throw new NotFoundException("Airport not found");
      const happenedAt: Prisma.DateTimeFilter = {};
      if (filters.from) happenedAt.gte = airportLocalMidnight(filters.from, airport.timezone);
      if (filters.to) happenedAt.lt = airportLocalMidnight(addLocalDays(filters.to, 1), airport.timezone);
      const status = filters.status === "issued" ? { invoiceNumber: { not: null } }
        : filters.status === "draft" ? { invoiceNumber: null, tariffVersionId: { not: null } }
          : filters.status === "pending_pricing" ? { invoiceNumber: null, tariffVersionId: null } : {};
      const rows = await tx.invoice.findMany({
        where: {
          airportId, ...status,
          ...(filters.operatorId ? { movement: { operatorId: filters.operatorId } } : {}),
          ...(filters.from || filters.to ? { happenedAt } : {}),
        },
        orderBy: [{ happenedAt: "desc" }, { id: "asc" }],
        include: invoiceListInclude,
      });
      return rows.map((row) => this.listItem(row));
    });
  }

  private listItem(row: InvoiceListRow): DraftInvoice {
    const { movement } = row;
    const totals = row.pricing
      ? invoiceTotals(
          row,
          invoicePricingSchema.parse(row.pricing),
          manualLinesSchema.parse(row.manualLines),
          movement.airport.timezone,
        )
      : { pricing: null, manualLines: [] };
    return {
      id: row.id, movementId: row.movementId, happenedAt: row.happenedAt.toISOString(), mtowKg: row.mtowKg,
      flightNumber: movement.flightNumber, operatorId: movement.operator.id, operatorName: movement.operator.name,
      direction: movement.direction, currency: row.currency,
      status: row.invoiceNumber !== null ? "issued" : row.tariffVersionId ? "draft" : "pending_pricing",
      tariffVersionId: row.tariffVersionId, bdtPerUsd: row.bdtPerUsd,
      exchangeRateEffectiveDate: row.exchangeRateEffectiveDate?.toISOString().slice(0, 10) ?? null,
      invoiceNumber: row.invoiceNumber, issuedAt: row.issuedAt?.toISOString() ?? null, ...totals,
    };
  }

  private async calculatePricing(
    tx: TenantTransaction,
    airportId: string,
    invoice: InvoiceForPricing,
    timezone: string,
    rules: unknown,
    bdtPerUsd: string | null,
  ): Promise<InvoicePricing> {
    const { movement } = invoice;
    const { passengers, cargoKg } = correctedMovementMeasures(movement, movement.entries);
    const held = movement.entries.find((entry) => entry.state === "holding" && !entry.correctionField);
    const cleared = movement.entries.find((entry) => entry.state === "cleared_to_land" && !entry.correctionField);
    // A departure's Parking starts when its paired Arrival reached a stand (#15).
    const parkingStartedAt = movement.direction === "departure"
      ? await parkingStart(tx, airportId, movement.id)
      : undefined;
    return priceMovement({
      movement: movement.direction === "departure"
        ? {
            direction: "departure", happenedAt: invoice.happenedAt, route: movement.route,
            priority: movement.priority, emergency: movement.emergency, mtowKg: invoice.mtowKg,
            traffic: passengers === null ? "cargo" : "passenger",
            passengers: passengers ?? 0, cargoKg: cargoKg ?? 0, parkingStartedAt,
          }
        : {
            direction: "arrival", happenedAt: invoice.happenedAt, route: movement.route,
            priority: movement.priority, emergency: movement.emergency, mtowKg: invoice.mtowKg,
            traffic: passengers === null ? "cargo" : "passenger",
            passengers: passengers ?? 0, cargoKg: cargoKg ?? 0,
            holdingMinutes: held && cleared
              ? Math.max(0, cleared.occurredAt.getTime() - held.occurredAt.getTime()) / 60000
              : 0,
          },
      airportTimeZone: timezone, rules: tariffRulesSchema.parse(rules), vatRateBps: invoice.vatRateBasisPoints,
      ...(invoice.currency === "USD" && bdtPerUsd ? { currency: "USD", bdtPerUsd } : { currency: "BDT" }),
    });
  }
}

function airportDay(at: Date, timeZone: string): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value;
  return new Date(`${part("year")}-${part("month")}-${part("day")}T00:00:00.000Z`);
}

function airportLocalMidnight(date: string, timeZone: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  const target = Date.UTC(year!, month! - 1, day!);
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    hourCycle: "h23",
  });
  let instant = target;
  for (let attempt = 0; attempt < 3; attempt++) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(instant)).map(({ type, value }) => [type, value]));
    const local = Date.UTC(
      Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second),
    );
    const next = instant + target - local;
    if (next === instant) break;
    instant = next;
  }
  return new Date(instant);
}

function addLocalDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, day! + days)).toISOString().slice(0, 10);
}

/**
 * When a departure's Parking starts (#15): the moment its paired Arrival reached a stand.
 * An unpaired departure never parked, so it has no Parking period to bill.
 */
async function parkingStart(tx: TenantTransaction, airportId: string, departureId: string): Promise<Date | undefined> {
  const departure = await tx.movement.findFirst({
    where: { airportId, id: departureId, direction: "departure" },
    select: {
      arrival: {
        select: {
          entries: { ...parkedEntries, select: { occurredAt: true } },
        },
      },
    },
  });
  return departure?.arrival?.entries[0]?.occurredAt ?? undefined;
}
