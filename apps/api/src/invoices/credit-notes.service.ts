import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { type CreditNote, type IssueCreditNoteInput, creditableInvoiceLines, invoicePricingSchema } from "@runwayledger/contracts";
import { lockAirport } from "../arrivals/movement-locks";
import { Prisma, type CreditNote as CreditNoteRow } from "../generated/prisma/client";
import { TenantDatabase, type TenantTransaction } from "../tenancy";
import { renderCreditNotePdf } from "./credit-note-pdf";
import { invoiceTotals, manualLinesSchema } from "./invoice-totals";

@Injectable()
export class CreditNotesService {
  constructor(private readonly database: TenantDatabase) {}

  issue(airportId: string, invoiceId: string, actorId: string, input: IssueCreditNoteInput): Promise<CreditNote> {
    return this.database.run(airportId, async (tx) => {
      // Keep the remaining value check and number allocation in the same Airport lock.
      const { timezone } = await lockAirport(tx, airportId);
      const existing = await findCreditNote(tx, airportId, input.idempotencyKey);
      if (existing) return replayCreditNote(existing, invoiceId, input);

      const invoice = await tx.invoice.findUnique({ where: { airportId_id: { airportId, id: invoiceId } } });
      if (!invoice) throw new NotFoundException("Invoice not found at this Airport");
      if (invoice.invoiceNumber === null || !invoice.pricing) {
        throw new ConflictException("Only issued Invoices can be credited");
      }

      const { pricing, manualLines } = invoiceTotals(
        invoice, invoicePricingSchema.parse(invoice.pricing), manualLinesSchema.parse(invoice.manualLines), timezone,
      );
      const { _sum, _max } = await tx.creditNote.aggregate({
        where: { airportId, invoiceId }, _sum: { amountMinor: true }, _max: { creditNoteNumber: true },
      });
      // The request key can differ across tabs. A regular confirmation can only
      // spend against the Credit Note list it was prepared from.
      const expected = input.expectedLatestCreditNoteNumber;
      if (expected !== undefined && _max.creditNoteNumber !== expected) {
        throw new ConflictException("Credit Notes changed. Cancel this confirmation and review the updated Credit Notes before trying again.");
      }
      const remaining = BigInt(pricing.totalMinor) - (_sum.amountMinor ?? 0n);
      let amountMinor = remaining;
      let lineKeys: string[] = [];
      if (input.mode === "amount") amountMinor = BigInt(input.amountMinor);
      if (input.mode === "lines") {
        lineKeys = input.lineKeys;
        const lines = new Map(creditableInvoiceLines(pricing, manualLines).map((line) => [line.key, line.amountMinor]));
        const alreadyCredited = await tx.creditNote.findFirst({
          where: { airportId, invoiceId, lineKeys: { hasSome: lineKeys } }, select: { id: true },
        });
        if (alreadyCredited) throw new ConflictException("An Invoice line is already credited");
        amountMinor = 0n;
        for (const key of lineKeys) {
          const amount = lines.get(key);
          if (amount === undefined) throw new BadRequestException("Select a positive charge line on this issued Invoice");
          amountMinor += BigInt(amount);
        }
      }
      if (amountMinor <= 0n || amountMinor > remaining) {
        throw new ConflictException("Credit Note exceeds the Invoice's remaining amount");
      }

      const previous = await tx.creditNote.findFirst({
        where: { airportId }, orderBy: { creditNoteNumber: "desc" }, select: { creditNoteNumber: true },
      });
      const note = await tx.creditNote.create({
        data: {
          airportId, invoiceId, creditNoteNumber: (previous?.creditNoteNumber ?? 0) + 1,
          amountMinor, lineKeys, reason: input.reason, issuedById: actorId,
          idempotencyKey: input.idempotencyKey, idempotencyMode: input.mode,
        },
      });
      return view(note, invoice.invoiceNumber, invoice.currency);
    }).catch(async (error: unknown) => {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
      // A uniqueness failure rolls back the insert. Read the winner in a new Airport transaction.
      const existing = await this.database.run(airportId, (tx) => findCreditNote(tx, airportId, input.idempotencyKey));
      if (!existing) throw error;
      return replayCreditNote(existing, invoiceId, input);
    });
  }

  list(airportId: string, invoiceId: string): Promise<CreditNote[]> {
    return this.database.run(airportId, async (tx) => {
      const invoice = await tx.invoice.findUnique({
        where: { airportId_id: { airportId, id: invoiceId } },
        select: { invoiceNumber: true, currency: true, creditNotes: { orderBy: { creditNoteNumber: "asc" } } },
      });
      if (!invoice) throw new NotFoundException("Invoice not found at this Airport");
      const { invoiceNumber, currency, creditNotes } = invoice;
      if (invoiceNumber === null) return [];
      return creditNotes.map((note) => view(note, invoiceNumber, currency));
    });
  }

  async pdf(airportId: string, invoiceId: string, noteId: string) {
    const { note, airport } = await this.database.run(airportId, async (tx) => {
      const row = await tx.creditNote.findFirst({
        where: { airportId, invoiceId, id: noteId },
        include: {
          invoice: {
            select: {
              invoiceNumber: true, currency: true,
              movement: { select: { airport: { select: { icaoCode: true, timezone: true } } } },
            },
          },
        },
      });
      if (!row || row.invoice.invoiceNumber === null) throw new NotFoundException("Credit Note not found for this Invoice");
      return {
        note: view(row, row.invoice.invoiceNumber, row.invoice.currency),
        airport: row.invoice.movement.airport,
      };
    });
    return { fileName: `credit-note-${note.creditNoteNumber}.pdf`, bytes: await renderCreditNotePdf(note, airport) };
  }
}

function findCreditNote(tx: TenantTransaction, airportId: string, idempotencyKey: string) {
  return tx.creditNote.findUnique({
    where: { airportId_idempotencyKey: { airportId, idempotencyKey } },
    include: { invoice: { select: { invoiceNumber: true, currency: true } } },
  });
}

function replayCreditNote(
  note: NonNullable<Awaited<ReturnType<typeof findCreditNote>>>,
  invoiceId: string,
  input: IssueCreditNoteInput,
): CreditNote {
  if (note.invoiceId !== invoiceId || note.reason !== input.reason || note.idempotencyMode !== input.mode
    || (input.mode === "amount" && note.amountMinor !== BigInt(input.amountMinor))
    || (input.mode === "lines" && (note.lineKeys.length !== input.lineKeys.length
      || !input.lineKeys.every((key) => note.lineKeys.includes(key))))) {
    throw new ConflictException("This Credit Note key was already used with different details");
  }
  const { invoiceNumber, currency } = note.invoice;
  if (invoiceNumber === null) throw new ConflictException("Only issued Invoices can be credited");
  return view(note, invoiceNumber, currency);
}

function view(note: CreditNoteRow, invoiceNumber: number, currency: CreditNote["currency"]): CreditNote {
  return {
    id: note.id, invoiceId: note.invoiceId, invoiceNumber, currency,
    creditNoteNumber: note.creditNoteNumber, amountMinor: Number(note.amountMinor),
    reason: note.reason, issuedAt: note.issuedAt.toISOString(), lineKeys: note.lineKeys,
  };
}
