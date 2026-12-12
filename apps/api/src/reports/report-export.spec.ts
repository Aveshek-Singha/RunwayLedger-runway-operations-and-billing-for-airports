import type { AirportReport } from "@runwayledger/contracts";
import { describe, expect, it } from "vitest";
import { readWorkbook } from "../test/workbook";
import { reportResponse } from "./report-export";

const names = ["= Sample Operator", "+ Sample Operator", "- Sample Operator", "@ Sample Operator"];
const report: AirportReport = {
  title: "Operator report",
  timezone: "Asia/Dhaka",
  tables: [{ title: "Operators", columns: ["Operator"], rows: names.map((name) => [name]) }],
};

describe("Report export text cells", () => {
  it("apostrophe-prefixes formula-like text in CSV cells", async () => {
    const file = await reportResponse(report, "operators", "csv");
    if (!("getStream" in file)) throw new Error("Expected a CSV download");
    const bytes = await consume(file.getStream());

    expect(bytes.toString("utf8").split("\r\n").slice(1, -1)).toEqual(
      names.map((name) => `"'${name}"`),
    );
  });

  it("stores formula-like text as shared strings with no worksheet formulas", async () => {
    const file = await reportResponse(report, "operators", "xlsx");
    if (!("getStream" in file)) throw new Error("Expected an Excel download");
    const workbook = readWorkbook(await consume(file.getStream()));
    expect(workbook.hasFormulas).toBe(false);
    expect(workbook.textCells).toEqual(["Operator", ...names]);
  });
});

async function consume(stream: NodeJS.ReadableStream): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}
