import { describe, expect, it } from "vitest";
import { formatAirportTime, fromAirportWallTime, timeZoneOffsetLabel, toAirportWallTime } from "./time";

const instant = "2026-12-10T03:30:00.000Z";

describe("Airport time", () => {
  it("shows an instant in the Airport's time zone", () => {
    expect(formatAirportTime(instant, "Asia/Dhaka")).toBe("10 Dec 2026, 09:30");
    expect(formatAirportTime(instant, "Asia/Dhaka", "date")).toBe("10 Dec 2026");
    expect(formatAirportTime(instant, "Asia/Dhaka", "time")).toBe("09:30");
  });

  it("turns an instant into the Airport's wall time for a datetime input", () => {
    expect(toAirportWallTime(instant, "Asia/Dhaka")).toBe("2026-12-10T09:30");
    expect(toAirportWallTime("2026-12-09T20:15:00.000Z", "Asia/Dhaka")).toBe("2026-12-10T02:15");
  });

  it("turns the Airport's wall time back into a UTC instant", () => {
    expect(fromAirportWallTime("2026-12-10T09:30", "Asia/Dhaka")).toBe(instant);
    expect(fromAirportWallTime("2026-07-01T12:00", "Europe/London")).toBe("2026-07-01T11:00:00.000Z");
  });

  it("rejects a wall time that is not a date and time", () => {
    expect(fromAirportWallTime("", "Asia/Dhaka")).toBeNull();
    expect(fromAirportWallTime("10 Dec", "Asia/Dhaka")).toBeNull();
  });

  it("rejects nonexistent wall times without changing valid times around the clock change", () => {
    expect(fromAirportWallTime("2026-03-29T01:30", "Europe/London")).toBeNull();
    expect(fromAirportWallTime("2026-03-29T00:30", "Europe/London")).toBe("2026-03-29T00:30:00.000Z");
    expect(fromAirportWallTime("2026-03-29T02:30", "Europe/London")).toBe("2026-03-29T01:30:00.000Z");
  });

  it("labels the zone with its UTC offset", () => {
    expect(timeZoneOffsetLabel("Asia/Dhaka", instant)).toBe("UTC+06:00");
  });
});
