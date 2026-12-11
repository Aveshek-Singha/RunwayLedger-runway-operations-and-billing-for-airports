import { describe, expect, it } from "vitest";
import { formatMoney, parseMoneyInput } from "./money";

describe("formatMoney", () => {
  it("shows minor units as a coded amount with two decimals", () => {
    expect(formatMoney(125050, "BDT")).toBe("BDT 1,250.50");
    expect(formatMoney(9900, "USD")).toBe("USD 99.00");
  });

  it("keeps the sign on a negative amount", () => {
    expect(formatMoney(-125000, "BDT")).toBe("-BDT 1,250.00");
  });
});

describe("parseMoneyInput", () => {
  it("reads a typed amount into minor units", () => {
    expect(parseMoneyInput("1,250.5")).toEqual({ ok: true, minor: 125050 });
    expect(parseMoneyInput(" 12 ")).toEqual({ ok: true, minor: 1200 });
    expect(parseMoneyInput("0.07")).toEqual({ ok: true, minor: 7 });
  });

  it("treats an empty field as no amount", () => {
    expect(parseMoneyInput("")).toEqual({ ok: true, minor: null });
  });

  it("names the rule a bad amount breaks", () => {
    expect(parseMoneyInput("12.345")).toEqual({ ok: false, message: "Use at most 2 decimal places." });
    expect(parseMoneyInput("-5")).toEqual({ ok: false, message: "Enter an amount such as 1,250.00." });
    expect(parseMoneyInput("abc")).toEqual({ ok: false, message: "Enter an amount such as 1,250.00." });
  });
});
