"use client";

import { type ReactNode, useState } from "react";
import { type Column, DataTable, formatMoney, Tabs } from "@runwayledger/ui";
import { creditNotes, inBdt, type Invoice, issuedInvoices } from "@/mocks/invoices";
import { Facts, Screen, Section } from "@/screens/kit";
import { ExportActions, localDay, matches, NO_FILTERS, ReportFilterBar, type ReportFilters } from "@/screens/report-kit";
import { usePreviewQuery, usePreviewState, useRetry, useRows } from "@/screens/preview-state";

const bdt = (minor: number) => formatMoney(minor, "BDT");

/** Revenue is issued Invoices less Credit Notes, in BDT at each Invoice's own rate. Drafts never count. */
type Entry = { id: string; day: string; operatorName: string; invoiceBdt: number; creditBdt: number };

function entries(filters: ReportFilters): Entry[] {
  const fromInvoices = issuedInvoices.map((invoice) => ({ id: invoice.id, day: localDay(invoice.issuedAt!), operatorName: invoice.operator.name, invoiceBdt: inBdt(invoice.totalMinor, invoice.currency), creditBdt: 0 }));
  const fromCredits = creditNotes.map((note) => {
    const invoice = issuedInvoices.find((item) => item.id === note.invoiceId)!;
    return { id: note.id, day: localDay(note.issuedAt), operatorName: invoice.operator.name, invoiceBdt: 0, creditBdt: inBdt(note.amountMinor, note.currency) };
  });
  return [...fromInvoices, ...fromCredits].filter((entry) => matches(filters, { at: `${entry.day}T12:00:00.000+06:00`, operatorName: entry.operatorName }));
}

type Summary = { key: string; invoiced: number; credited: number; net: number; count: number };

function summarise(list: Entry[], keyOf: (entry: Entry) => string): Summary[] {
  const groups = new Map<string, Summary>();
  for (const entry of list) {
    const key = keyOf(entry);
    const row = groups.get(key) ?? { key, invoiced: 0, credited: 0, net: 0, count: 0 };
    row.invoiced += entry.invoiceBdt;
    row.credited += entry.creditBdt;
    row.net = row.invoiced - row.credited;
    row.count += entry.invoiceBdt > 0 ? 1 : 0;
    groups.set(key, row);
  }
  return [...groups.values()].sort((a, b) => a.key.localeCompare(b.key));
}

const summaryColumns = (header: string): Column<Summary>[] => [
  { key: "key", header, rowHeader: true, cell: (row) => row.key },
  { key: "count", header: "Invoices issued", numeric: true, cell: (row) => row.count },
  { key: "invoiced", header: "Invoiced", numeric: true, cell: (row) => bdt(row.invoiced) },
  { key: "credited", header: "Credited", numeric: true, cell: (row) => bdt(row.credited) },
  { key: "net", header: "Revenue", numeric: true, emphasis: true, cell: (row) => bdt(row.net) },
];

const billingColumns: Column<Invoice>[] = [
  { key: "invoice", header: "Invoice", rowHeader: true, cell: (invoice) => invoice.number },
  { key: "movement", header: "Movement", cell: (invoice) => `${invoice.flightNumber}, ${invoice.direction}` },
  { key: "operator", header: "Operator", cell: (invoice) => invoice.operator.name },
  { key: "aircraft", header: "Aircraft", cell: (invoice) => invoice.registration },
  { key: "vat", header: "VAT", numeric: true, cell: (invoice) => formatMoney(invoice.vatMinor, invoice.currency) },
  { key: "total", header: "Total", numeric: true, cell: (invoice) => formatMoney(invoice.totalMinor, invoice.currency) },
  { key: "bdt", header: "Total in BDT", numeric: true, emphasis: true, cell: (invoice) => bdt(inBdt(invoice.totalMinor, invoice.currency)) },
];

export default function RevenueReportsScreen() {
  const preview = usePreviewState();
  const retry = useRetry();
  const [tab, setTab] = useState("billing");
  const [filters, setFilters] = usePreviewQuery(NO_FILTERS);
  const list = entries(filters);
  const billing = useRows(issuedInvoices.filter((invoice) => matches(filters, { at: invoice.movementAt, operatorName: invoice.operator.name })));
  const daily = useRows(summarise(list, (entry) => entry.day));
  const byOperator = useRows(summarise(list, (entry) => entry.operatorName));
  const total = summarise(list, () => "Period")[0];

  const report = (name: string, description: string, body: ReactNode) => (
    <Section title={name} description={description} actions={<ExportActions report={name} />}>
      {body}
    </Section>
  );

  return (
    <Screen
      title="Revenue reports"
      description="Revenue is issued Invoices less Credit Notes, in BDT at each Invoice's own Exchange rate. Drafts never count, and a Credit Note reduces revenue on the day it is issued. Finance and Management can open these; ATC cannot."
    >
      <ReportFilterBar label="Filter revenue reports" filters={filters} onApply={setFilters} />
      <Tabs
        label="Revenue reports"
        value={tab}
        onChange={setTab}
        tabs={[
          {
            id: "billing",
            label: "Aircraft billing",
            content: report("Aircraft billing report", "Each issued Invoice's Movement, its VAT and its total, converted to BDT at the Invoice's own rate. The Invoice itself carries every line.", <DataTable caption="Aircraft billing report" columns={billingColumns} state={billing} rowKey={(invoice) => invoice.id} empty={{ title: "No issued Invoices in this period" }} onRetry={retry} />),
          },
          {
            id: "daily",
            label: "Daily",
            content: report("Daily revenue report", "Each local day's issued Invoices and Credit Notes.", <DataTable caption="Daily revenue report" columns={summaryColumns("Day")} state={daily} rowKey={(row) => row.key} empty={{ title: "No revenue in this period" }} onRetry={retry} />),
          },
          {
            id: "range",
            label: "Date range",
            content: report(
              "Date-range revenue report",
              "The whole filtered period in one figure.",
              preview === "full" && total ? (
                <Facts
                  label="Revenue for the period"
                  items={[
                    ["Period", filters.from || filters.to ? `${filters.from || "the start"} to ${filters.to || "today"}` : "Every issued Invoice"],
                    ["Invoices issued", String(total.count)],
                    ["Invoiced", bdt(total.invoiced)],
                    ["Credited", bdt(total.credited)],
                    ["Revenue", bdt(total.net)],
                  ]}
                />
              ) : (
                <DataTable caption="Date-range revenue report" columns={summaryColumns("Period")} state={preview === "full" ? { status: "ready", rows: [] } : daily} rowKey={(row) => row.key} empty={{ title: "No revenue in this period" }} onRetry={retry} />
              ),
            ),
          },
          {
            id: "operator",
            label: "Operator",
            content: report("Operator revenue report", "Each Operator's revenue in the period, in BDT.", <DataTable caption="Operator revenue report" columns={summaryColumns("Operator")} state={byOperator} rowKey={(row) => row.key} empty={{ title: "No revenue in this period" }} onRetry={retry} />),
          },
        ]}
      />
    </Screen>
  );
}
