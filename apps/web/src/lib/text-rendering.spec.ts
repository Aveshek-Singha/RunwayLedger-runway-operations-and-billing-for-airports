import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DataTable } from "@runwayledger/ui";
import { describe, expect, it } from "vitest";

describe("User-supplied text rendering", () => {
  it.each([
    { text: "<sample>", encoded: "&lt;sample&gt;" },
    { text: "O'Brien & Co. \"Gate 2\"", encoded: "O&#x27;Brien &amp; Co. &quot;Gate 2&quot;" },
    { text: "ঢাকা ✈", encoded: "ঢাকা ✈" },
  ])("renders $text as text in the shared table", ({ text, encoded }) => {
    const html = renderToStaticMarkup(createElement(DataTable<{ id: string; text: string }>, {
      caption: "Text records",
      columns: [{ key: "text", header: "Text", cell: (row) => row.text }],
      state: { status: "ready", rows: [{ id: "example", text }] },
      rowKey: (row) => row.id,
    }));

    expect(html).toContain(encoded);
    expect(html).not.toMatch(/<(?:sample|script|img)\b/i);
  });

  it("keeps raw HTML insertion APIs out of the web and UI source", () => {
    const root = fileURLToPath(new URL("../../../../", import.meta.url));
    const rawHtmlSinks = ["dangerouslySet" + "InnerHTML", "inner" + "HTML"];
    const violations = ["apps/web/src", "packages/ui/src"].flatMap((directory) =>
      readdirSync(join(root, directory), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && /\.[cm]?[jt]sx?$/.test(entry.name))
        .flatMap((entry) => {
          const file = join(entry.parentPath, entry.name);
          const source = readFileSync(file, "utf8");
          return rawHtmlSinks.some((sink) => source.includes(sink)) ? [relative(root, file)] : [];
        }),
    );
    expect(violations).toEqual([]);
  });
});
