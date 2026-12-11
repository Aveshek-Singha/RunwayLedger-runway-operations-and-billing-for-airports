import { describe, expect, it } from "vitest";
import { invoiceListQuerySchema } from "./invoices";

describe("Invoice list filters", () => {
  it("accepts supported status, Operator and inclusive Airport-local date bounds", () => {
    expect(invoiceListQuerySchema.safeParse({
      status: "issued", operatorId: "550e8400-e29b-41d4-a716-446655440000", from: "2030-01-07", to: "2030-01-08",
    }).success).toBe(true);
  });

  it("rejects invalid dates, reversed ranges, unknown statuses and extra filters", () => {
    for (const input of [
      { from: "2030-02-30" },
      { from: "2030-01-08", to: "2030-01-07" },
      { status: "cancelled" },
      { operator: "QAR" },
    ]) {
      expect(invoiceListQuerySchema.safeParse(input).success).toBe(false);
    }
  });
});
