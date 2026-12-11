import { StreamableFile } from "@nestjs/common";
import type { AirportReport, ReportCell, ReportQuery } from "@runwayledger/contracts";
import PDFDocument from "pdfkit";
import writeExcelFile from "write-excel-file/node";

type ExportFormat = NonNullable<ReportQuery["format"]>;

const contentTypes = {
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
};

function csvCell(value: ReportCell) {
  if (value === null) return "";
  if (typeof value === "number") return String(value);
  // Spreadsheet apps may interpret an untrusted text cell as a formula.
  const plain = /^[\t\r\n]|^\s*[=+\-@＝＋－＠]/u.test(value) ? "'" + value : value;
  return '"' + plain.replaceAll('"', '""') + '"';
}

function csv(report: AirportReport) {
  const sections = report.tables.map(({ title, columns, rows }) => {
    const data = [columns, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
    return report.tables.length === 1 ? data : csvCell(title) + "\r\n" + data;
  });
  return Buffer.from("\uFEFF" + sections.join("\r\n\r\n") + "\r\n");
}

function excel(report: AirportReport) {
  return writeExcelFile(report.tables.map(({ title, columns, rows }) => ({
    sheet: title.slice(0, 31),
    data: [columns.map((value) => ({ value, fontWeight: "bold" as const })), ...rows],
  }))).toBuffer();
}

function pdf(report: AirportReport) {
  const document = new PDFDocument({ size: "A4", layout: "landscape", margin: 36, compress: false });
  const chunks: Buffer[] = [];
  const result = new Promise<Buffer>((resolve, reject) => {
    document.on("data", (chunk: Buffer) => chunks.push(chunk));
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
  });
  document.font("Helvetica-Bold").fontSize(20).text(report.title);
  document.font("Helvetica").fontSize(10).text(`Airport time: ${report.timezone}`);
  for (const { title, columns, rows } of report.tables) {
    document.moveDown().font("Helvetica-Bold").fontSize(13).text(title);
    document.font("Helvetica").fontSize(9);
    const width = (document.page.width - document.page.margins.left - document.page.margins.right) / columns.length;
    const table = document.table({ columnStyles: width, defaultStyle: { padding: 4, border: 0.5 } });
    table.row(columns.map((text) => ({ text, type: "TH", backgroundColor: "#e8eef5" })));
    for (const row of rows) table.row(row.map((cell) => String(cell ?? "")));
    table.end();
    if (rows.length === 0) document.moveDown(0.5).text("No results match these filters.");
  }
  document.end();
  return result;
}

const render = { csv, xlsx: excel, pdf };

/** The screen and downloads share the report tables produced by the same filters. */
export async function reportResponse(report: AirportReport, slug: string, format?: ExportFormat) {
  if (!format) return report;
  return new StreamableFile(await render[format](report), {
    type: contentTypes[format], disposition: `attachment; filename="${slug}.${format}"`,
  });
}
