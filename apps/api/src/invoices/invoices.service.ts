import { randomUUID } from "node:crypto";
import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import {
  type AddInvoiceLineInput, type DraftArrivalInvoice, type InvoiceManualLine,
  invoicePricingSchema, tariffRulesSchema,
} from "@runwayledger/contracts";
import { correctedMovementMeasures, movementHistory } from "../arrivals/movement-details";
import { lockAirport } from "../arrivals/movement-locks";
import { priceMovement } from "../pricing/pricing-engine";
import { TenantDatabase, type TenantTransaction } from "../tenancy";
import { invoiceTotals, manualLinesSchema } from "./invoice-totals";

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

      const { movement } = invoice;
      const { passengers, cargoKg } = correctedMovementMeasures(movement, movement.entries);
      const held = movement.entries.find((entry) => entry.state === "holding" && !entry.correctionField);
      const cleared = movement.entries.find((entry) => entry.state === "cleared_to_land" && !entry.correctionField);
      // A departure's Parking starts when its paired Arrival reached a stand (#15). An
      // unpaired departure has no stay to bill, so it carries departure charges only.
      const parkingStartedAt = movement.direction === "departure"
        ? await parkingStart(tx, airportId, movement.id)
        : undefined;
      const pricing = priceMovement({
        movement: movement.direction === "departure"
          ? {
              direction: "departure", happenedAt: invoice.happenedAt, route: movement.route,
              priority: movement.priority, emergency: movement.emergency, mtowKg: invoice.mtowKg,
              traffic: passengers === null ? "cargo" : "passenger",
              passengers: passengers ?? 0, cargoKg: cargoKg ?? 0,
              parkingStartedAt,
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
        airportTimeZone: timezone, rules: tariffRulesSchema.parse(tariff.rules), vatRateBps: invoice.vatRateBasisPoints,
        ...(rate ? { currency: "USD", bdtPerUsd: rate.bdtPerUsd } : { currency: "BDT" }),
      });
      invoiceTotals(
        { ...invoice, bdtPerUsd: rate?.bdtPerUsd ?? null },
        pricing,
        manualLinesSchema.parse(invoice.manualLines),
        timezone,
        movement.direction,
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
      const invoice = await tx.invoice.findUnique({
        where,
        include: { movement: { select: { direction: true } } },
      });
      if (!invoice) throw new NotFoundException("Invoice not found at this Airport");
      if (!invoice.pricing) throw new ConflictException("Invoice is pending pricing");
      const manualLines = change(manualLinesSchema.parse(invoice.manualLines));
      try {
        invoiceTotals(invoice, invoicePricingSchema.parse(invoice.pricing), manualLines, timezone, invoice.movement.direction);
      } catch (error) {
        if (error instanceof RangeError) throw new BadRequestException(error.message);
        throw error;
      }
      await tx.invoice.update({ where, data: { manualLines } });
    });
  }

  list(airportId: string): Promise<DraftArrivalInvoice[]> {
    return this.database.run(airportId, async (tx) => {
      const rows = await tx.invoice.findMany({
        where: { airportId },
        orderBy: [{ happenedAt: "desc" }, { id: "asc" }],
        include: {
          movement: { select: { flightNumber: true, direction: true, operator: { select: { name: true } }, airport: { select: { timezone: true } } } },
        },
      });
      return rows.map((row) => {
        const { id, movementId, happenedAt, currency, movement, tariffVersionId, bdtPerUsd } = row;
        const totals = row.pricing
          ? invoiceTotals(
              row,
              invoicePricingSchema.parse(row.pricing),
              manualLinesSchema.parse(row.manualLines),
              movement.airport.timezone,
              movement.direction,
            )
          : { pricing: null, manualLines: [] };
        return {
          id, movementId, happenedAt: happenedAt.toISOString(), currency,
          flightNumber: movement.flightNumber, operatorName: movement.operator.name,
          status: tariffVersionId ? "draft" : "pending_pricing", tariffVersionId, bdtPerUsd, ...totals,
        };
      });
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
          entries: {
            where: { state: "on_stand", correctionField: null },
            orderBy: { sequence: "desc" },
            take: 1,
            select: { occurredAt: true },
          },
        },
      },
    },
  });
  return departure?.arrival?.entries[0]?.occurredAt ?? undefined;
}
