"use client";

import Link from "next/link";
import { Fragment, useMemo, useState } from "react";
import { AirportTime, Button, Checkbox, type Column, ConfirmDialog, DataTable, FilterBar, formatMoney, SelectField, type SortState, StatusBadge, TextField } from "@runwayledger/ui";
import { activeAirport } from "@/mocks/airports";
import { allInvoices, type Invoice } from "@/mocks/invoices";
import { operators } from "@/mocks/registry";
import { Screen, Section } from "@/screens/kit";
import styles from "@/screens/screens.module.css";
import { useNotSent, usePreviewQuery, useRetry, useRows } from "@/screens/preview-state";

const tz = activeAirport.timezone;

const HREFS: Record<string, string> = {
  "DM 7": "/screens/draft-arrival",
  "EX 96": "/screens/draft-departure",
  "DM 6": "/screens/draft-departure?draft=overnight",
  "EX 300": "/screens/draft-departure?draft=unpaired",
  "SCL 18": "/screens/issued-invoice",
};

function name(invoice: Invoice) {
  return invoice.number ? `Invoice ${invoice.number}` : `Draft, ${invoice.flightNumber}`;
}

const columns: Column<Invoice>[] = [
  {
    key: "invoice",
    header: "Invoice",
    rowHeader: true,
    cell: (invoice) => (HREFS[invoice.flightNumber] ? <Link className={styles.cellLink} href={HREFS[invoice.flightNumber]!}>{name(invoice)}</Link> : name(invoice)),
  },
  { key: "status", header: "Status", cell: (invoice) => <StatusBadge kind="invoice" state={invoice.status} /> },
  { key: "movement", header: "Movement", cell: (invoice) => `${invoice.flightNumber}, ${invoice.direction}` },
  { key: "operator", header: "Operator", cell: (invoice) => invoice.operator.name },
  { key: "date", header: "Movement date", sortable: true, cell: (invoice) => <AirportTime value={invoice.movementAt} timeZone={tz} style="date" /> },
  { key: "total", header: "Total", numeric: true, sortable: true, cell: (invoice) => formatMoney(invoice.totalMinor, invoice.currency) },
  {
    key: "rate",
    header: "Exchange rate",
    cell: (invoice) => (invoice.exchangeRate ? `${invoice.exchangeRate.bdtPerUsd}${invoice.status === "draft" ? ", in force now" : ""}` : "None, BDT"),
  },
];

type Filters = { status: string; operator: string; from: string; to: string };
const NO_FILTERS: Filters = { status: "", operator: "", from: "", to: "" };

export default function InvoicesScreen() {
  const retry = useRetry();
  const notSent = useNotSent();
  const [filters, setFilters] = usePreviewQuery(NO_FILTERS);
  const [filterReset, setFilterReset] = useState(0);
  function clearFilters() {
    setFilters(NO_FILTERS);
    setFilterReset((count) => count + 1);
  }
  const [sort, setSort] = useState<SortState>({ key: "date", direction: "descending" });
  const [issuing, setIssuing] = useState<Invoice | null>(null);
  const [noRate, setNoRate] = useState(false);
  const [issueError, setIssueError] = useState<string>();

  const rows = useMemo(() => {
    const day = (iso: string) => iso.slice(0, 10);
    const list = allInvoices.filter(
      (invoice) =>
        (!filters.status || invoice.status === filters.status) &&
        (!filters.operator || invoice.operator.id === filters.operator) &&
        (!filters.from || day(invoice.movementAt) >= filters.from) &&
        (!filters.to || day(invoice.movementAt) <= filters.to),
    );
    const sign = sort?.direction === "ascending" ? 1 : -1;
    return [...list].sort((a, b) => sign * (sort?.key === "total" ? a.totalMinor - b.totalMinor : a.movementAt.localeCompare(b.movementAt)));
  }, [filters, sort]);
  const state = useRows(rows);
  const active = Object.values(filters).filter(Boolean).length;

  return (
    <Screen
      title="Invoices"
      description="Drafts appear when a Movement is recorded and stay open to Finance until issued. An issued Invoice has its number for good and never changes."
    >
      <Section title="Find Invoices" description="By status, Operator and Movement date.">
        <FilterBar
          label="Filter Invoices"
          activeCount={active}
          onApply={(data) => setFilters({ status: String(data.get("status") ?? ""), operator: String(data.get("operator") ?? ""), from: String(data.get("from") ?? ""), to: String(data.get("to") ?? "") })}
          onClear={clearFilters}
        >
          <Fragment key={JSON.stringify([filterReset, filters])}>
            <SelectField label="Status" name="status" defaultValue={filters.status} options={[{ value: "", label: "Any status" }, { value: "draft", label: "Draft" }, { value: "issued", label: "Issued" }]} />
            <SelectField label="Operator" name="operator" defaultValue={filters.operator} options={[{ value: "", label: "Any Operator" }, ...operators.map((operator) => ({ value: operator.id, label: operator.name }))]} />
            <TextField label="From" name="from" type="date" defaultValue={filters.from} />
            <TextField label="To" name="to" type="date" defaultValue={filters.to} />
          </Fragment>
        </FilterBar>
        <DataTable
          caption="Invoices"
          columns={columns}
          state={state}
          rowKey={(invoice) => invoice.id}
          sort={sort}
          onSortChange={setSort}
          rowActions={(invoice) =>
            invoice.status === "draft" ? (
              <Button size="small" aria-label={`Issue the draft for ${invoice.flightNumber}`} onClick={() => setIssuing(invoice)}>
                Issue
              </Button>
            ) : null
          }
          empty={
            active
              ? { title: "No Invoices match these filters", action: <Button size="small" onClick={clearFilters}>Clear filters</Button> }
              : { title: "No Invoices yet", description: "A draft appears here when ATC records a landing or a departure." }
          }
          footer={state.status === "ready" && state.rows.length > 0 ? <p>{state.rows.length} Invoices</p> : undefined}
          onRetry={retry}
        />
        <Checkbox
          label="Preview: issuing a USD draft finds no Exchange rate"
          hint="Shows the rule the API names when Finance has not entered a rate for the issue date."
          checked={noRate}
          onChange={(event) => setNoRate(event.target.checked)}
        />
      </Section>
      <ConfirmDialog
        open={issuing !== null}
        title={issuing ? `Issue the draft for ${issuing.flightNumber}?` : ""}
        confirmLabel="Issue Invoice"
        error={issueError}
        onCancel={() => {
          setIssuing(null);
          setIssueError(undefined);
        }}
        onConfirm={() => {
          if (issuing?.currency === "USD" && noRate) {
            setIssueError("No Exchange rate is in force on 10 Dec 2026. Add one under Exchange rates, then issue again.");
            return;
          }
          notSent("Issue Invoice");
          setIssuing(null);
        }}
      >
        {issuing && (
          <p>
            It takes the next number in {activeAirport.iataCode}&apos;s Invoice sequence, total {formatMoney(issuing.totalMinor, issuing.currency)}, and can never change again; a mistake after this is put right with a Credit Note.
            {issuing.currency === "USD" && " It keeps the Exchange rate in force on the issue date."}
          </p>
        )}
      </ConfirmDialog>
    </Screen>
  );
}
