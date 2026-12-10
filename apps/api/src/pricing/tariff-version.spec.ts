import { describe, expect, it } from "vitest";
import { findTariffVersion } from "./tariff-version";

const first = {
  id: "first",
  effectiveFrom: new Date("2026-11-30T18:00:00Z"),
  effectiveTo: new Date("2026-12-09T18:00:00Z"),
};
const second = {
  id: "second",
  effectiveFrom: new Date("2026-12-09T18:00:00Z"),
  effectiveTo: null,
};

describe("findTariffVersion", () => {
  it.each([
    { at: "2026-11-30T17:59:59.999Z", expected: undefined },
    { at: "2026-11-30T18:00:00Z", expected: first },
    { at: "2026-12-09T17:59:59.999Z", expected: first },
    { at: "2026-12-09T18:00:00Z", expected: second },
    { at: "2026-12-09T18:00:00.001Z", expected: second },
    { at: "2027-01-01T00:00:00Z", expected: second },
  ])("selects the version in force at $at", ({ at, expected }) => {
    expect(findTariffVersion([second, first], new Date(at))).toBe(expected);
  });

  it.each([
    { name: "an expired version", versions: [first] },
    { name: "an empty schedule", versions: [] },
  ])("returns no version for $name", ({ versions }) => {
    expect(
      findTariffVersion(versions, new Date("2026-12-09T18:00:00Z")),
    ).toBeUndefined();
  });

  it.each([
    { name: "chronological", versions: [first, second] },
    { name: "reverse chronological", versions: [second, first] },
  ])("uses the same version boundaries in $name order", ({ versions }) => {
    expect(
      findTariffVersion(versions, new Date("2026-11-30T17:59:59.999Z")),
    ).toBeUndefined();
    expect(
      findTariffVersion(versions, new Date("2026-12-09T17:59:59.999Z")),
    ).toBe(first);
    expect(findTariffVersion(versions, second.effectiveFrom)).toBe(second);
  });
});
