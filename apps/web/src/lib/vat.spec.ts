import { describe, expect, it } from "vitest";
import { basisPointsToVatPercent, vatPercentToBasisPoints } from "./vat";

describe("vatPercentToBasisPoints", () => {
  it.each([
    ["15", 1500],
    ["7.5", 750],
    ["7.25", 725],
    ["0", 0],
    ["100", 10_000],
  ])("reads %s%% as %i basis points", (percent, expected) => {
    expect(vatPercentToBasisPoints(percent)).toBe(expected);
  });

  it.each(["", "abc", "-5", "7.125", "100.01", "15%"])("refuses %j", (percent) => {
    expect(vatPercentToBasisPoints(percent)).toBeNull();
  });
});

describe("basisPointsToVatPercent", () => {
  it.each([
    [1500, "15%"],
    [750, "7.5%"],
    [725, "7.25%"],
    [0, "0%"],
  ])("shows %i basis points as %s", (basisPoints, expected) => {
    expect(basisPointsToVatPercent(basisPoints)).toBe(expected);
  });
});
