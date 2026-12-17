import type { AirportReport, ReportCell } from "@runwayledger/contracts";
import { unzipSync } from "fflate";

function csvCell(value: ReportCell): string {
  if (value === null) return "";
  if (typeof value === "number") return String(value);
  const safe = /^[\t\r\n]|^\s*[=+\-@＝＋－＠]/u.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

/** Expected spreadsheet representation of the visible report tables. */
export function reportCsv(report: AirportReport): string {
  const sections = report.tables.map(({ title, columns, rows }) => {
    const data = [columns, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
    return report.tables.length === 1 ? data : csvCell(title) + "\r\n" + data;
  });
  return "\uFEFF" + sections.join("\r\n\r\n") + "\r\n";
}

function xmlText(value: string): string {
  const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, entity: string) => {
    if (entity.startsWith("#x")) return String.fromCodePoint(parseInt(entity.slice(2), 16));
    if (entity.startsWith("#")) return String.fromCodePoint(Number(entity.slice(1)));
    return entities[entity] ?? _;
  });
}

/** Read the workbook's cells in worksheet order for comparison with the screen. */
export function workbookCells(bytes: Buffer): { cells: string[]; hasFormulas: boolean } {
  const files = unzipSync(bytes);
  const shared = Buffer.from(files["xl/sharedStrings.xml"]!).toString("utf8");
  const strings = [...shared.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map(([, value]) => xmlText(value!));
  const sheets = Object.keys(files).filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((name) => Buffer.from(files[name]!).toString("utf8"));
  return {
    hasFormulas: sheets.some((sheet) => /<f(?:\s|>|\/)/.test(sheet)),
    cells: sheets.flatMap((sheet) => [...sheet.matchAll(/<c\b([^>]*)><v>([^<]*)<\/v><\/c>/g)]
      .map(([, attributes, value]) => /\bt="s"/.test(attributes!) ? strings[Number(value)]! : value!)
      .filter((value) => value !== "")),
  };
}

/** PDFKit emits uncompressed text operators for these reports. */
export function pdfText(bytes: Buffer): string {
  const decoder = new TextDecoder("windows-1252");
  return bytes.toString("latin1").split("\n")
    .filter((line) => /\bTJ\b/.test(line))
    .map((line) => [...line.matchAll(/<([\da-f]+)>/gi)]
      .map(([, hex]) => decoder.decode(Buffer.from(hex!, "hex"))).join(""))
    .join(" ").replace(/\s+/g, " ").trim();
}
