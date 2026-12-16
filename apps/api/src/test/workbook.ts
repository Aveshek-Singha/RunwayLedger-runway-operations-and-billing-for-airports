import { createRequire } from "node:module";
import { resolve } from "node:path";

/** Read text cells from the workbook writer's ZIP without starting a spreadsheet app. */
export function readWorkbook(bytes: Buffer) {
  const require = createRequire(resolve("package.json"));
  const { unzipSync } = createRequire(require.resolve("write-excel-file/node"))("fflate") as {
    unzipSync: (data: Uint8Array) => Record<string, Uint8Array>;
  };
  const entries = unzipSync(bytes);
  const strings = Buffer.from(entries["xl/sharedStrings.xml"]!).toString("utf8");
  const values = [...strings.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map(([, value]) => value);
  const sheets = Object.entries(entries)
    .filter(([path]) => /^xl\/worksheets\/sheet\d+\.xml$/.test(path))
    .map(([, contents]) => Buffer.from(contents).toString("utf8"));
  return {
    hasFormulas: sheets.some((sheet) => /<f(?:\s|>|\/)/.test(sheet)),
    numericCells: sheets.flatMap((sheet) =>
      [...sheet.matchAll(/<c\b(?![^>]*\bt="s")[^>]*><v>([^<]+)<\/v><\/c>/g)]
        .map(([, value]) => Number(value)),
    ),
    textCells: sheets.flatMap((sheet) =>
      [...sheet.matchAll(/<c\b[^>]*\bt="s"[^>]*><v>(\d+)<\/v><\/c>/g)]
        .map(([, index]) => values[Number(index)]),
    ),
  };
}
