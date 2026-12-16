import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import {
  creditableInvoiceLines, invoicePricingSchema, type AirportReport, type ReportQuery, type ReportTable, type RevenueReportKind,
} from "@runwayledger/contracts";
import type { Invoice, Prisma } from "../generated/prisma/client";
import { invoiceTotals, manualLinesSchema } from "../invoices/invoice-totals";
import { ConfigurationClock } from "../runway-configuration/configuration-clock";
import { TenantDatabase } from "../tenancy";
import { airportReportClock, candidateTimes, includesDay, reportOptions } from "./report-filters";

type Revenue = { issued: bigint; credited: bigint };
const emptyRevenue = (): Revenue => ({ issued: 0n, credited: 0n });
const net = ({ issued, credited }: Revenue) => issued - credited;
const amountCells = (revenue: Revenue) => [major(revenue.issued), major(revenue.credited), major(net(revenue))];
const completedEntry = { state: { in: ["landed", "departed"] }, correctionField: null } satisfies Prisma.MovementEntryWhereInput;

@Injectable()
export class RevenueReportsService {
  constructor(private readonly database: TenantDatabase, private readonly clock: ConfigurationClock) {}

  options(airportId: string) {
    return this.database.run(airportId, (tx) => reportOptions(tx, airportId));
  }

  get(airportId: string, kind: RevenueReportKind, query: ReportQuery): Promise<AirportReport> {
    return this.database.run(airportId, async (tx) => {
      const airport = await tx.organization.findUnique({
        where: { id: airportId }, select: { timezone: true, baseCurrency: true },
      });
      if (!airport) throw new NotFoundException("Airport not found");
      const { timezone, baseCurrency } = airport;
      const local = airportReportClock(timezone);
      if (kind === "daily-revenue" && query.from && query.to && query.from !== query.to) {
        throw new BadRequestException("Choose one Airport date for the daily revenue report");
      }
      const day = query.from ?? query.to ?? local(this.clock.now()).day;
      const period = kind === "daily-revenue" ? { from: day, to: day } : query;
      const times = candidateTimes(period);
      const detailed = kind === "aircraft-billing";
      const activity: Prisma.InvoiceWhereInput[] = [{ issuedAt: times }, { creditNotes: { some: { issuedAt: times } } }];
      if (detailed) activity.push({ payments: { some: { recordedAt: times } } });
      const invoices = await tx.invoice.findMany({
        where: {
          airportId, invoiceNumber: { not: null }, OR: period.from || period.to ? activity : undefined,
          movement: { operatorId: query.operatorId, ...(query.runwayId && {
            entries: { some: { ...completedEntry, runwayId: query.runwayId } },
          }) },
        },
        orderBy: { invoiceNumber: "asc" },
        include: {
          creditNotes: { where: { issuedAt: times }, orderBy: { creditNoteNumber: "asc" } },
          payments: detailed && { where: { recordedAt: times }, orderBy: [{ recordedAt: "asc" }, { id: "asc" }] },
          tariffVersion: detailed && { select: { effectiveFrom: true } },
          movement: { select: {
            flightNumber: true, direction: true, operator: { select: { id: true, name: true } },
            aircraft: detailed && { select: { registration: true } },
            entries: {
              where: completedEntry, orderBy: { sequence: "asc" }, take: 1,
              select: { runway: { select: { designator: true } } },
            },
          } },
        },
      });
      const total = emptyRevenue();
      const operators = new Map<string, Revenue & { name: string }>();
      const detail = billingTables(baseCurrency);
      for (const invoice of invoices) {
        const { issuedAt, invoiceNumber } = invoice;
        if (issuedAt === null || invoiceNumber === null) continue;
        const issuedInPeriod = includesDay(local(issuedAt).day, period);
        const notes = invoice.creditNotes.filter((note) => includesDay(local(note.issuedAt).day, period));
        const payments = detailed ? invoice.payments.filter((payment) => includesDay(local(payment.recordedAt).day, period)) : [];
        if (!issuedInPeriod && !notes.length && !payments.length) continue;
        const { pricing, manualLines } = invoiceTotals(invoice, invoicePricingSchema.parse(invoice.pricing),
          manualLinesSchema.parse(invoice.manualLines), timezone);
        const issued = issuedInPeriod ? baseMinor(invoice, BigInt(pricing.totalMinor), baseCurrency) : 0n;
        const credits = notes.map((note) => ({ ...note, baseAmount: baseMinor(invoice, note.amountMinor, baseCurrency) }));
        const credited = credits.reduce((sum, note) => sum + note.baseAmount, 0n);
        const { movement, currency } = invoice;
        if (detailed) {
          detail.movements.rows.push([
            movement.flightNumber, movement.direction === "arrival" ? "Arrival" : "Departure", movement.aircraft.registration,
            movement.operator.name, movement.entries[0]?.runway?.designator ?? null, local(invoice.happenedAt).timestamp,
            invoiceNumber, major(issued - credited),
          ]);
          detail.invoices.rows.push([
            invoiceNumber, local(issuedAt).timestamp, currency, invoice.bdtPerUsd,
            major(pricing.subtotalMinor), major(pricing.vatMinor), major(pricing.totalMinor), invoice.mtowKg,
            invoice.tariffVersion?.effectiveFrom.toISOString().slice(0, 10) ?? null,
          ]);
          for (const line of pricing.lines) {
            const rate = "minorUnitsBdt" in line.rate
              ? `BDT ${major(line.rate.minorUnitsBdt)}`
              : `${line.rate.basisPoints / 100}% ${line.rate.effect}`;
            detail.lines.rows.push([invoiceNumber, line.type, line.basis, line.quantity, rate, currency, major(line.amountMinor), null]);
          }
          for (const line of manualLines) {
            if (line.removed || line.amountMinor === null) continue;
            detail.lines.rows.push([
              invoiceNumber, line.description, "Manual line", 1, `BDT ${major(line.rateMinor)}`,
              currency, major(line.amountMinor), line.reason,
            ]);
          }
          const labels = new Map(creditableInvoiceLines(pricing, manualLines).map(({ key, label }) => [key, label]));
          for (const note of credits) {
            detail.notes.rows.push([
              invoiceNumber, note.creditNoteNumber, local(note.issuedAt).timestamp, currency,
              major(note.amountMinor), major(note.baseAmount), note.reason,
              note.lineKeys.map((key) => labels.get(key)).filter(Boolean).join(", ") || null,
            ]);
          }
          for (const payment of payments) {
            detail.payments.rows.push([
              invoiceNumber, local(payment.recordedAt).timestamp, payment.method, payment.reference,
              currency, major(payment.amountMinor),
            ]);
          }
        }
        total.issued += issued;
        total.credited += credited;
        const { id, name } = invoice.movement.operator;
        const operator = operators.get(id) ?? { name, ...emptyRevenue() };
        operator.issued += issued;
        operator.credited += credited;
        operators.set(id, operator);
      }
      if (detailed) return { title: "Aircraft billing", timezone, tables: Object.values(detail) };
      const columns = [`Issued (${baseCurrency})`, `Credit Notes (${baseCurrency})`, `Net revenue (${baseCurrency})`];
      if (kind === "operator-revenue") {
        const rows = [...operators.values()]
          .sort((a, b) => net(a) === net(b) ? a.name.localeCompare(b.name) : net(a) > net(b) ? -1 : 1)
          .map((revenue) => [revenue.name, ...amountCells(revenue)]);
        return { title: "Operator revenue", timezone, tables: [{ title: "Operator revenue", columns: ["Operator", ...columns], rows }] };
      }
      const daily = kind === "daily-revenue";
      const title = daily ? "Daily revenue" : "Date-range revenue";
      const totals = amountCells(total);
      return { title, timezone, airportDate: daily ? day : undefined, tables: [{
        title,
        columns: daily ? ["Airport date", ...columns] : columns,
        rows: [daily ? [day, ...totals] : totals],
      }] };
    });
  }
}

function billingTables(baseCurrency: string): Record<"movements" | "invoices" | "lines" | "notes" | "payments", ReportTable> {
  return {
    movements: { title: "Movements", columns: [
      "Movement", "Direction", "Aircraft", "Operator", "Runway", "Completed (Airport time)", "Invoice", `Net revenue (${baseCurrency})`,
    ], rows: [] },
    invoices: { title: "Issued Invoices", columns: [
      "Invoice", "Issued (Airport time)", "Billing currency", "BDT per USD", "Subtotal", "VAT", "Total", "MTOW (kg)", "Tariff effective from",
    ], rows: [] },
    lines: { title: "Charge lines", columns: ["Invoice", "Charge", "Basis", "Quantity", "Rate", "Billing currency", "Amount", "Reason"], rows: [] },
    notes: { title: "Credit Notes", columns: [
      "Invoice", "Credit Note", "Issued (Airport time)", "Billing currency", "Amount", `Amount (${baseCurrency})`, "Reason", "Credited lines",
    ], rows: [] },
    payments: { title: "Payments", columns: ["Invoice", "Recorded (Airport time)", "Method", "Reference", "Billing currency", "Amount"], rows: [] },
  };
}

function baseMinor(invoice: Invoice, amount: bigint, baseCurrency: string): bigint {
  if (invoice.currency === baseCurrency) return amount;
  if (invoice.currency !== "USD" || baseCurrency !== "BDT" || !invoice.bdtPerUsd) {
    throw new Error("Invoice has no Exchange rate for the Airport base currency");
  }
  // USD and BDT both have 100 minor units. Round the converted document half up.
  const [whole, fraction = ""] = invoice.bdtPerUsd.split(".");
  const scale = 10n ** BigInt(fraction.length);
  const numerator = amount * BigInt(whole + fraction);
  return (numerator * 2n + scale) / (scale * 2n);
}

function major(minor: bigint | number): number {
  const value = Number(minor);
  if (!Number.isSafeInteger(value)) throw new RangeError("Report amount is out of range");
  return value / 100;
}
