import { describe, expect, it } from "vitest";
import { errorMessage } from "./api";

describe("errorMessage", () => {
  it("lists each invalid field", () => {
    const body = {
      message: "Invalid request",
      issues: [
        { path: "timezone", message: "Timezone must be an IANA name such as Asia/Dhaka" },
        { path: "icaoCode", message: "ICAO code must be 4 letters" },
      ],
    };
    expect(errorMessage(body, 400)).toBe(
      "timezone: Timezone must be an IANA name such as Asia/Dhaka; icaoCode: ICAO code must be 4 letters",
    );
  });

  it("uses the API's message when there are no field issues", () => {
    expect(errorMessage({ message: "An Airport with this ICAO or IATA code already exists" }, 409)).toBe(
      "An Airport with this ICAO or IATA code already exists",
    );
  });

  it("falls back to the status when the body says nothing useful", () => {
    expect(errorMessage(null, 502)).toBe("Request failed (502)");
  });
});
