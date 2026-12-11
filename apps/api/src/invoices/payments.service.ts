import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import {
  invoicePricingSchema, type BillingBalances, type RecordedPayment, type RecordPaymentInput,
} from "@runwayledger/contracts";
import { lockAirport } from "../arrivals/movement-locks";
import type { Invoice } from "../generated/prisma/client";
import { TenantDatabase } from "../tenancy";
import { invoiceTotals, manualLinesSchema } from "./invoice-totals";

const balanceEntries = {
  creditNotes: { select: { amountMinor: true } },
  payments: { select: { amountMinor: true } },
} as const;

@Injectable()
export class PaymentsService {
  constructor(private readonly database: TenantDatabase) {}

  record(airportId: string, invoiceId: string, actorId: string, input: RecordPaymentInput): Promise<RecordedPayment> {
    return this.database.run(airportId, async (tx) => {
      // Use the same lock as Credit Note issuance so the balance check sees the last committed write.
      const { timezone } = await lockAirport(tx, airportId);
      const invoice = await tx.invoice.findUnique({
        where: { airportId_id: { airportId, id: invoiceId } },
        include: balanceEntries,
      });
      if (!invoice) throw new NotFoundException("Invoice not found at this Airport");
      if (invoice.invoiceNumber === null) throw new ConflictException("Only issued Invoices can receive payments");

      const amountMinor = BigInt(input.amountMinor);
      if (amountMinor > invoiceBalance(invoice, timezone)) {
        throw new ConflictException("Payment exceeds the Invoice's outstanding balance");
      }
      const payment = await tx.payment.create({
        data: { ...input, airportId, invoiceId, amountMinor, recordedById: actorId },
      });
      return {
        ...input, id: payment.id, invoiceId, currency: invoice.currency, recordedAt: payment.recordedAt.toISOString(),
      };
    });
  }

  balances(airportId: string): Promise<BillingBalances> {
    return this.database.run(airportId, async (tx) => {
      // Read the Invoices and their related entries while the other billing writes wait.
      const { timezone } = await lockAirport(tx, airportId);
      const issued = await tx.invoice.findMany({
        where: { airportId, invoiceNumber: { not: null } },
        include: {
          ...balanceEntries,
          movement: { select: { operator: { select: { id: true, name: true } } } },
        },
        orderBy: { invoiceNumber: "asc" },
      });
      type OperatorTotal = Omit<BillingBalances["operators"][number], "balanceMinor"> & { balanceMinor: bigint };
      const totals = new Map<string, OperatorTotal>();
      const invoices = issued.map((invoice) => {
        const balance = invoiceBalance(invoice, timezone);
        const { id: operatorId, name: operatorName } = invoice.movement.operator;
        const { currency } = invoice;
        const key = `${operatorId}:${currency}`;
        const group = totals.get(key);
        if (group) group.balanceMinor += balance;
        else totals.set(key, { operatorId, operatorName, currency, balanceMinor: balance });
        return { invoiceId: invoice.id, currency, balanceMinor: Number(balance) };
      });
      const operators = [...totals.values()]
        .sort((a, b) => a.operatorName.localeCompare(b.operatorName)
          || a.operatorId.localeCompare(b.operatorId) || a.currency.localeCompare(b.currency))
        .map((row) => ({ ...row, balanceMinor: row.balanceMinor.toString() }));
      return { invoices, operators };
    });
  }
}

type AmountEntry = { amountMinor: bigint };

function invoiceBalance(
  invoice: Invoice & { creditNotes: AmountEntry[]; payments: AmountEntry[] },
  timezone: string,
): bigint {
  const { pricing } = invoiceTotals(
    invoice, invoicePricingSchema.parse(invoice.pricing), manualLinesSchema.parse(invoice.manualLines), timezone,
  );
  const afterCredits = invoice.creditNotes.reduce((balance, note) => balance - note.amountMinor, BigInt(pricing.totalMinor));
  return invoice.payments.reduce((balance, payment) => balance - payment.amountMinor, afterCredits);
}
