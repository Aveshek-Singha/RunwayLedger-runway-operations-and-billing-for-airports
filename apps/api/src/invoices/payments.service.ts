import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import {
  invoicePricingSchema, type BillingBalances, type RecordedPayment, type RecordPaymentInput,
} from "@runwayledger/contracts";
import { lockAirport } from "../arrivals/movement-locks";
import { Prisma, type Invoice, type Payment } from "../generated/prisma/client";
import { TenantDatabase, type TenantTransaction } from "../tenancy";
import { invoiceTotals, manualLinesSchema } from "./invoice-totals";

const balanceEntries = {
  creditNotes: { select: { amountMinor: true } },
  payments: { select: { amountMinor: true } },
} as const;

@Injectable()
export class PaymentsService {
  constructor(private readonly database: TenantDatabase) {}

  async record(airportId: string, invoiceId: string, actorId: string, input: RecordPaymentInput): Promise<RecordedPayment> {
    try {
      return await this.database.run(airportId, async (tx) => {
        // Use the same lock as Credit Note issuance so the balance check sees the last committed write.
        const { timezone } = await lockAirport(tx, airportId);
        const existing = await findPayment(tx, airportId, input.idempotencyKey);
        if (existing) return replayPayment(existing, invoiceId, input);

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
        return paymentView(payment, invoice.currency);
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
      // The failed insert rolled back. Read the winning row in a fresh Airport transaction.
      const existing = await this.database.run(airportId, (tx) => findPayment(tx, airportId, input.idempotencyKey));
      if (!existing) throw error;
      return replayPayment(existing, invoiceId, input);
    }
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

function findPayment(tx: TenantTransaction, airportId: string, idempotencyKey: string) {
  return tx.payment.findUnique({
    where: { airportId_idempotencyKey: { airportId, idempotencyKey } },
    include: { invoice: { select: { currency: true } } },
  });
}

function replayPayment(
  payment: Payment & { invoice: { currency: RecordedPayment["currency"] } },
  invoiceId: string,
  input: RecordPaymentInput,
): RecordedPayment {
  if (payment.invoiceId !== invoiceId || payment.amountMinor !== BigInt(input.amountMinor)
    || payment.method !== input.method || payment.reference !== input.reference) {
    throw new ConflictException("This Payment key was already used with different details");
  }
  return paymentView(payment, payment.invoice.currency);
}

function paymentView(payment: Payment, currency: RecordedPayment["currency"]): RecordedPayment {
  return {
    id: payment.id, invoiceId: payment.invoiceId, currency, amountMinor: Number(payment.amountMinor),
    method: payment.method, reference: payment.reference, recordedAt: payment.recordedAt.toISOString(),
  };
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
