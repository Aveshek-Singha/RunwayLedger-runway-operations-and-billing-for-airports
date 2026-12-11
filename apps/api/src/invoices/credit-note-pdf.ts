import type { CreditNote } from "@runwayledger/contracts";
import { dateTime, formatMoney, openBillingPdf } from "./invoice-pdf";

export function renderCreditNotePdf(note: CreditNote, airport: { icaoCode: string; timezone: string }): Promise<Buffer> {
  const { document, bytes } = openBillingPdf();
  document.font("Helvetica-Bold").fontSize(20).text("RunwayLedger");
  document.fontSize(16).text(`Credit Note ${note.creditNoteNumber}`, { align: "right" });
  document.moveDown();
  document.font("Helvetica").fontSize(11)
    .text(`Airport: ${airport.icaoCode}`)
    .text(`Invoice ${note.invoiceNumber}`)
    .text(`Issued: ${dateTime(note.issuedAt, airport.timezone)} (${airport.timezone})`)
    .moveDown()
    .text(`Reason: ${note.reason}`)
    .moveDown()
    .font("Helvetica-Bold")
    .text(`Amount credited: ${formatMoney(note.amountMinor, note.currency)}`);
  document.end();
  return bytes;
}
