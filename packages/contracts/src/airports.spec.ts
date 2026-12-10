import { describe, expect, it } from "vitest";
import { createAirportSchema } from "./airports";

const dhaka = {
  name: "Hazrat Shahjalal International",
  icaoCode: "vghs",
  iataCode: "dac",
  timezone: "Asia/Dhaka",
  baseCurrency: "bdt",
  vatRateBasisPoints: 1500,
};

describe("createAirportSchema", () => {
  it("accepts an Airport and upper-cases its codes", () => {
    expect(createAirportSchema.parse(dhaka)).toMatchObject({
      icaoCode: "VGHS",
      iataCode: "DAC",
      baseCurrency: "BDT",
    });
  });

  it("rejects a timezone that is not an IANA name", () => {
    const result = createAirportSchema.safeParse({ ...dhaka, timezone: "Dhaka time" });
    expect(result.success).toBe(false);
  });

  it("rejects a VAT rate that is not whole basis points", () => {
    expect(createAirportSchema.safeParse({ ...dhaka, vatRateBasisPoints: 7.5 }).success).toBe(false);
  });
});
