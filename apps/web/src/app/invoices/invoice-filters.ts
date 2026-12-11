import type { DraftInvoice } from "@runwayledger/contracts";

export type InvoiceFilters = {
  status: DraftInvoice["status"] | "all";
  operatorId: string;
  from: string;
  to: string;
};

export function filterInvoices(
  invoices: readonly DraftInvoice[],
  filters: InvoiceFilters,
  timeZone: string,
): DraftInvoice[] {
  const localDate = (value: string) => {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(new Date(value));
    const part = (name: string) => parts.find(({ type }) => type === name)?.value ?? "";
    return `${part("year")}-${part("month")}-${part("day")}`;
  };

  return invoices.filter((invoice) => {
    if (filters.status !== "all" && invoice.status !== filters.status) return false;
    if (filters.operatorId && invoice.operatorId !== filters.operatorId) return false;
    const date = localDate(invoice.happenedAt);
    if (filters.from && date < filters.from) return false;
    if (filters.to && date > filters.to) return false;
    return true;
  });
}
