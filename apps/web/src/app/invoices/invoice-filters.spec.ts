import { describe, expect, it } from "vitest";
import type { DraftInvoice } from "@runwayledger/contracts";
import { filterInvoices } from "./invoice-filters";

function invoice(overrides: Partial<DraftInvoice>): DraftInvoice {
  return {
    id: "invoice-1", movementId: "movement-1", happenedAt: "2030-01-07T02:00:00.000Z", mtowKg: 20000,
    flightNumber: "TST101", operatorId: "operator-1", operatorName: "Test Operator", direction: "arrival",
    currency: "BDT", status: "draft", tariffVersionId: "tariff-1", bdtPerUsd: null,
    exchangeRateEffectiveDate: null, invoiceNumber: null, issuedAt: null, pricing: null, manualLines: [],
    ...overrides,
  };
}

describe("filterInvoices", () => {
  it("filters by status, Operator and date in the Airport timezone", () => {
    const rows = [
      invoice({ id: "issued", status: "issued", invoiceNumber: 1, operatorId: "operator-1" }),
      invoice({ id: "draft", happenedAt: "2030-01-07T18:30:00.000Z", operatorId: "operator-2" }),
      invoice({ id: "pending", status: "pending_pricing", happenedAt: "2030-01-14T02:00:00.000Z" }),
    ];

    expect(filterInvoices(rows, {
      status: "issued", operatorId: "operator-1", from: "2030-01-07", to: "2030-01-07",
    }, "Asia/Dhaka").map(({ id }) => id)).toEqual(["issued"]);
    expect(filterInvoices(rows, { status: "all", operatorId: "", from: "", to: "" }, "Asia/Dhaka"))
      .toHaveLength(3);
  });
});
