import { describe, expect, it } from "vitest";
import { formatMinor, parseMinor } from "./invoice-money";

describe("Invoice amounts", () => {
  it("parses valid BDT or USD amounts as integer minor units", () => {
    expect(parseMinor(" 20 ")).toBe(2000);
    expect(parseMinor("20.5")).toBe(2050);
    expect(parseMinor("20.05")).toBe(2005);
    expect(parseMinor("0")).toBe(0);
  });

  it("refuses blanks, negatives and fractional minor units", () => {
    for (const amount of [null, "", "   ", "-0.01", "0.001", "1e2", "1,000"]) {
      expect(parseMinor(amount)).toBeNaN();
    }
  });

  it("formats fractional, zero and credit balances with the Invoice currency", () => {
    expect(formatMinor(105, "BDT")).toBe("BDT 1.05");
    expect(formatMinor(0, "BDT")).toBe("BDT 0.00");
    expect(formatMinor(-5n, "USD")).toBe("USD -0.05");
  });
});
