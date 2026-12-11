import PDFDocument from "pdfkit";
import type { DraftInvoice } from "@runwayledger/contracts";

export type IssuedInvoicePdf = Pick<
  DraftInvoice,
  "invoiceNumber" | "issuedAt" | "happenedAt" | "currency" | "bdtPerUsd" | "exchangeRateEffectiveDate" | "pricing" | "manualLines"
> & {
  airportName: string;
  icaoCode: string;
  iataCode: string;
  operatorName: string;
  flightNumber: string;
  direction: "arrival" | "departure";
  timeZone: string;
  vatRateBasisPoints: number;
};

export async function renderInvoicePdf(invoice: IssuedInvoicePdf): Promise<Buffer> {
  if (invoice.invoiceNumber === null || invoice.issuedAt === null || invoice.pricing === null) {
    throw new Error("Only issued Invoices can be rendered");
  }

  const { document, bytes } = openBillingPdf();

  document.font("Helvetica-Bold").fontSize(20).text("RunwayLedger");
  document.font("Helvetica-Bold").fontSize(16).text(`Invoice ${invoice.invoiceNumber}`, { align: "right" });
  document.moveDown(0.5);
  document.font("Helvetica").fontSize(10)
    .text(`${invoice.airportName} (${invoice.icaoCode} / ${invoice.iataCode})`)
    .text(`Operator: ${invoice.operatorName}`)
    .text(`Movement: ${invoice.flightNumber} · ${invoice.direction === "arrival" ? "Arrival" : "Departure"}`)
    .text(`Movement date: ${dateTime(invoice.happenedAt, invoice.timeZone)}`)
    .text(`Issued: ${dateTime(invoice.issuedAt, invoice.timeZone)}`);
  if (invoice.bdtPerUsd && invoice.exchangeRateEffectiveDate) {
    document.text(`Exchange rate: ${invoice.bdtPerUsd} BDT per USD (effective ${invoice.exchangeRateEffectiveDate})`);
  }
  document.moveDown();

  const rows = [
    ...invoice.pricing.lines.map((line) => ({
      description: line.type,
      basis: label(line.basis),
      quantity: quantity(line.quantity),
      rate: "minorUnitsBdt" in line.rate
        ? formatMoney(line.rate.minorUnitsBdt, "BDT")
        : `${(line.rate.basisPoints / 100).toFixed(2)}% ${line.rate.effect}`,
      amount: formatMoney(line.amountMinor, invoice.currency),
    })),
    ...invoice.manualLines.filter((line) => !line.removed).map((line) => ({
      description: line.description,
      basis: "Flat",
      quantity: "1",
      rate: formatMoney(line.rateMinor, "BDT"),
      amount: formatMoney(line.amountMinor ?? 0, invoice.currency),
    })),
  ];

  const columns = [50, 235, 325, 380, 480];
  const widths = [180, 85, 50, 95, 67];
  const drawTableHeader = () => {
    document.font("Helvetica-Bold").fontSize(9);
    const y = document.y;
    ["Charge", "Basis", "Quantity", "Rate", "Amount"].forEach((title, index) => {
      document.text(title, columns[index]!, y, { width: widths[index]!, align: index > 1 ? "right" : "left" });
    });
    document.y = y + 13;
    document.moveDown(0.6);
    document.moveTo(48, document.y).lineTo(547, document.y).stroke();
    document.moveDown(0.35);
    document.font("Helvetica").fontSize(9);
  };
  drawTableHeader();

  for (const row of rows) {
    const rowHeight = Math.max(18, document.heightOfString(row.description, { width: widths[0]! }) + 2);
    if (document.y + rowHeight + 90 > document.page.height - 48) {
      document.addPage();
      drawTableHeader();
    }
    const y = document.y;
    document.text(row.description, columns[0]!, y, { width: widths[0]! });
    document.text(row.basis, columns[1]!, y, { width: widths[1]! });
    document.text(row.quantity, columns[2]!, y, { width: widths[2]!, align: "right" });
    document.text(row.rate, columns[3]!, y, { width: widths[3]!, align: "right" });
    document.text(row.amount, columns[4]!, y, { width: widths[4]!, align: "right" });
    document.y = y + rowHeight;
  }

  const pricing = invoice.pricing;
  const totalsHeight = 76;
  if (document.y + totalsHeight > document.page.height - 48) document.addPage();
  document.moveDown(0.3);
  document.moveTo(48, document.y).lineTo(547, document.y).stroke();
  document.moveDown(0.45);
  document.font("Helvetica").fontSize(10);
  totalLine(document, "Subtotal", formatMoney(pricing.subtotalMinor, invoice.currency));
  totalLine(document, `VAT (${(invoice.vatRateBasisPoints / 100).toFixed(2)}%)`, formatMoney(pricing.vatMinor, invoice.currency));
  document.font("Helvetica-Bold");
  totalLine(document, "Total", formatMoney(pricing.totalMinor, invoice.currency));
  document.end();
  return bytes;
}

function totalLine(document: PDFKit.PDFDocument, labelText: string, amount: string): void {
  const y = document.y;
  document.text(labelText, 330, y, { width: 115, align: "right" });
  document.text(amount, 455, y, { width: 92, align: "right" });
  document.moveDown(0.35);
}

export function openBillingPdf() {
  const document = new PDFDocument({ size: "A4", margin: 48, compress: false });
  const chunks: Buffer[] = [];
  const bytes = new Promise<Buffer>((resolve, reject) => {
    document.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
  });
  return { document, bytes };
}

export function formatMoney(minor: number, currency: "BDT" | "USD"): string {
  const absolute = Math.abs(minor);
  const major = Math.floor(absolute / 100);
  const grouped = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(major);
  return `${minor < 0 ? "-" : ""}${currency} ${grouped}.${String(absolute % 100).padStart(2, "0")}`;
}

export function dateTime(value: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium", timeStyle: "short", timeZone,
  }).format(new Date(value));
}

function quantity(value: number): string {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 }).format(value);
}

function label(value: string): string {
  return value.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (first) => first.toUpperCase());
}
