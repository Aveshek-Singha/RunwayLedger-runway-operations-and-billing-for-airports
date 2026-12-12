"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import {
  addInvoiceLineSchema, type Airport, type BillingBalances, type DraftInvoice, type InvoicePricing, removeInvoiceLineSchema,
} from "@runwayledger/contracts";
import { AirportTime, Button, type Column, ConfirmDialog, DataTable, EmptyState, ErrorState, LoadingState, SelectField, StatusBadge, TextField } from "@runwayledger/ui";
import { api, issueMessages } from "@/lib/api";
import { apiUrl } from "@/lib/api-status";
import { AccessLoadError, useAirportAccess } from "../access-load-error";
import { Screen, Section } from "../screen";
import screenStyles from "../screen.module.css";
import { filterInvoices, type InvoiceFilters } from "./invoice-filters";
import { CreditNotes } from "./credit-notes";
import { formatMinor, parseMinor } from "./invoice-money";
import { balanceLabel, PaymentForm } from "./payments";
import styles from "./invoices.module.css";

/** How each kind of Movement reads on an Invoice. */
const directionLabels = { arrival: "Arrival", departure: "Departure" } as const;
const statusOptions = [
  { value: "all", label: "All statuses" },
  { value: "pending_pricing", label: "Pending pricing" },
  { value: "draft", label: "Draft" },
  { value: "issued", label: "Issued" },
];

export default function InvoicesPage() {
  const { session, airport, role, loading, failed } = useAirportAccess();

  return (
    <Screen title="Invoices" description="Review draft Invoices for recorded Movements and manage issued Invoices.">
      {failed ? <AccessLoadError lookup={failed} /> : loading ? <LoadingState label="Loading Airport access…" />
        : session.data && airport.data && role.data?.role === "finance"
          ? <InvoiceList key={airport.data.id} airportId={airport.data.id} />
          : <p>Sign in as Finance for the active Airport to view Invoices.</p>}
    </Screen>
  );
}

function InvoiceList({ airportId }: { airportId: string }) {
  const path = `/airports/${airportId}/invoices`;
  const [rows, setRows] = useState<DraftInvoice[]>();
  const [balances, setBalances] = useState<BillingBalances>();
  const [timezone, setTimezone] = useState("UTC");
  const [loadError, setLoadError] = useState("");
  const [commandError, setCommandError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [issuing, setIssuing] = useState<DraftInvoice | null>(null);
  const [filters, setFilters] = useState<InvoiceFilters>({ status: "all", operatorId: "", from: "", to: "" });

  const refresh = useCallback(async (signal?: AbortSignal) => {
    setLoadError("");
    try {
      const [invoices, airport, currentBalances] = await Promise.all([
        api<DraftInvoice[]>(path), api<Airport>(`/airports/${airportId}`),
        api<BillingBalances>(`${path}/balances`),
      ]);
      if (!invoices.ok) throw new Error(invoices.message);
      if (!airport.ok) throw new Error(airport.message);
      if (!currentBalances.ok) throw new Error(currentBalances.message);
      if (signal?.aborted) return;
      setRows(invoices.data);
      setBalances(currentBalances.data);
      setTimezone(airport.data.timezone);
      setCommandError("");
    } catch (issue) {
      if (!signal?.aborted) setLoadError(issue instanceof Error ? issue.message : "Could not load Invoices.");
    }
  }, [airportId, path]);

  useEffect(() => {
    const abort = new AbortController();
    void refresh(abort.signal);
    return () => abort.abort();
  }, [refresh]);

  async function command(action: string, notice: string, body?: unknown) {
    setBusy(true);
    setCommandError("");
    setNotice("");
    try {
      const result = await api<unknown>(`${path}/${action}`, { method: "POST", body });
      if (!result.ok) throw new Error(result.message);
      setNotice(notice);
      await refresh();
      return true;
    } catch (issue) {
      setCommandError(issue instanceof Error ? issue.message : "Could not update the Invoice.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const operators = [...new Map((rows ?? []).map((invoice) => [invoice.operatorId, invoice.operatorName])).entries()]
    .sort((left, right) => left[1].localeCompare(right[1]));
  const visibleRows = rows ? filterInvoices(rows, filters, timezone) : undefined;
  const invoiceBalances = new Map(balances?.invoices.map((invoice) => [invoice.invoiceId, invoice.balanceMinor]));

  return <>
    {loadError && <ErrorState title="Could not load Invoices" message={loadError} onRetry={() => void refresh()} />}
    {commandError && !issuing && <ErrorState title="Invoice update failed" message={commandError} />}
    {notice && <p role="status">{notice}</p>}
    {!!balances?.operators.length && <details className={styles.invoice}>
      <summary>Operator balances</summary>
      <div className={styles.invoiceBody}>
        <DataTable caption="Operator balances" columns={operatorBalanceColumns} state={{ status: "ready", rows: balances.operators }}
          rowKey={({ operatorId, currency }) => `${operatorId}:${currency}`} />
      </div>
    </details>}
    <Section title="Find Invoices" actions={<Button disabled={busy} onClick={() => void refresh()}>Refresh Invoices</Button>}>
      <fieldset className={screenStyles.fields} disabled={!rows}>
        <legend>Filter Invoices</legend>
        <SelectField label="Status" options={statusOptions} value={filters.status}
          onChange={(event) => setFilters({ ...filters, status: event.currentTarget.value as InvoiceFilters["status"] })} />
        <SelectField label="Operator" value={filters.operatorId}
          options={[{ value: "", label: "All Operators" }, ...operators.map(([value, label]) => ({ value, label }))]}
          onChange={(event) => setFilters({ ...filters, operatorId: event.currentTarget.value })} />
        <TextField label="From Airport date" type="date" value={filters.from}
          onChange={(event) => setFilters({ ...filters, from: event.currentTarget.value })} />
        <TextField label="To Airport date" type="date" value={filters.to}
          onChange={(event) => setFilters({ ...filters, to: event.currentTarget.value })} />
      </fieldset>
      {!rows && !loadError && <LoadingState label="Loading Invoices…" />}
      {rows?.length === 0 && <EmptyState title="No Invoices yet." />}
      {rows && visibleRows?.length === 0 && rows.length > 0 && <EmptyState title="No Invoices match these filters." />}
      {visibleRows?.map((invoice) => {
        const balance = invoiceBalances.get(invoice.id);
        const name = invoice.status === "issued" ? `Invoice ${invoice.invoiceNumber}` : invoice.flightNumber;
        return (
          <details className={styles.invoice} key={invoice.id}>
            <summary>
              <span className={styles.invoiceRow}>
                <strong>{name}</strong>
                <span>{invoice.status === "pending_pricing" ? "Pending pricing" : <StatusBadge kind="invoice" state={invoice.status} />}</span>
                <span>{invoice.status === "issued" && `${invoice.flightNumber}, `}{directionLabels[invoice.direction]}</span>
                <span>{invoice.operatorName}</span>
                <AirportTime value={invoice.happenedAt} timeZone={timezone} style="date" />
                {invoice.pricing && <span className="num">{formatMinor(invoice.pricing.totalMinor, invoice.currency)}</span>}
              </span>
            </summary>
            <div className={styles.invoiceBody}>
              <Section title={invoice.status === "draft" ? `Draft Invoice for ${invoice.flightNumber}` : name}
                actions={invoice.status === "draft" ? <Button variant="primary" disabled={busy}
                  onClick={() => { setCommandError(""); setIssuing(invoice); }}>Issue Invoice</Button>
                  : invoice.status === "issued" ? <a className={styles.tableLink} href={apiUrl(`${path}/${invoice.id}/pdf`)}>Download Invoice PDF</a>
                    : undefined}>
                <dl className={styles.facts}>
                  <div><dt>Operator</dt><dd>{invoice.operatorName}</dd></div>
                  <div><dt>Movement</dt><dd>{invoice.flightNumber}, {directionLabels[invoice.direction]}</dd></div>
                  <div><dt>{invoice.direction === "departure" ? "Departed" : "Landed"}</dt>
                    <dd><AirportTime value={invoice.happenedAt} timeZone={timezone} /> ({timezone})</dd></div>
                  <div><dt>Billing currency</dt><dd>{invoice.currency}</dd></div>
                  <div><dt>MTOW</dt><dd>{invoice.mtowKg} kg</dd></div>
                  {invoice.status === "issued" && <>
                    <div><dt>Invoice number</dt><dd>{invoice.invoiceNumber}</dd></div>
                    {invoice.issuedAt && <div><dt>Issued</dt><dd><AirportTime value={invoice.issuedAt} timeZone={timezone} /></dd></div>}
                  </>}
                </dl>
              </Section>
              {invoice.pricing ? <InvoiceDetails invoice={invoice} pricing={invoice.pricing}
                editable={invoice.status === "draft"} busy={busy} command={command} />
                : <p>Waiting for pricing. The {invoice.direction === "departure" ? "departure" : "landing"} is recorded.</p>}
              {invoice.status === "issued" && invoice.pricing &&
                <CreditNotes invoice={invoice} pricing={invoice.pricing} path={`${path}/${invoice.id}/credit-notes`}
                  timezone={timezone} onIssued={refresh} />}
              {invoice.status === "issued" && balance !== undefined && <Section title="Payments and balance">
                <p className="num">{balanceLabel(balance, invoice.currency)}</p>
                {balance > 0 && <PaymentForm invoiceId={invoice.id} currency={invoice.currency} busy={busy}
                  record={(input) => command(`${invoice.id}/payments`, "Payment recorded.", input)} />}
              </Section>}
            </div>
          </details>
        );
      })}
    </Section>
    <ConfirmDialog
      open={issuing !== null}
      title={`Issue the Invoice for ${issuing?.flightNumber ?? ""}?`}
      confirmLabel="Issue Invoice"
      busy={busy}
      error={commandError || undefined}
      onCancel={() => { setCommandError(""); setIssuing(null); }}
      onConfirm={async () => {
        if (!issuing || busy) return;
        if (await command(`${issuing.id}/issue`, "Invoice issued.")) setIssuing(null);
      }}
    >
      <p>Issuing assigns a permanent Invoice number and locks its charges.</p>
    </ConfirmDialog>
  </>;
}

const operatorBalanceColumns: Column<BillingBalances["operators"][number]>[] = [
  { key: "operator", header: "Operator", rowHeader: true, cell: ({ operatorName }) => operatorName },
  { key: "balance", header: "Balance", numeric: true, cell: ({ balanceMinor, currency }) => balanceLabel(BigInt(balanceMinor), currency) },
];

type Command = (path: string, notice: string, body?: unknown) => Promise<boolean>;

function InvoiceDetails({ invoice, pricing, editable, busy, command }: {
  invoice: DraftInvoice;
  pricing: InvoicePricing;
  editable: boolean;
  busy: boolean;
  command: Command;
}) {
  const [formError, setFormError] = useState("");
  const money = (amount: number) => formatMinor(amount, invoice.currency);
  const chargeRows: ChargeRow[] = [
    ...pricing.lines.map((line, index) => ({
      key: `tariff-${index}`,
      charge: line.type,
      basis: basisLabels[line.basis] ?? line.basis,
      quantity: line.basis === "percentage" ? formatMinor(line.quantity, "BDT") : line.quantity,
      rate: "minorUnitsBdt" in line.rate ? formatMinor(line.rate.minorUnitsBdt, "BDT") : `${line.rate.basisPoints / 100}% ${line.rate.effect}`,
      amount: money(line.amountMinor),
      amountBdt: formatMinor(line.baseAmountMinor, "BDT"),
    })),
    ...invoice.manualLines.filter((line) => !line.removed).map((line) => ({
      key: line.id, charge: line.description, reason: line.reason, basis: "Manual flat charge", quantity: 1,
      rate: formatMinor(line.rateMinor, "BDT"), amount: money(line.amountMinor ?? 0), amountBdt: formatMinor(line.rateMinor, "BDT"),
    })),
  ];

  async function addLine(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const rateMinor = parseMinor(values.get("price"));
    const parsed = addInvoiceLineSchema.safeParse({ description: values.get("description"), rateMinor, reason: values.get("reason") });
    setFormError(parsed.success ? "" : issueMessages(parsed.error.issues));
    if (parsed.success && await command(`${invoice.id}/manual-lines`, "Manual line added.", parsed.data)) form.reset();
  }

  async function removeLine(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const parsed = removeInvoiceLineSchema.safeParse({ reason: new FormData(event.currentTarget).get("reason") });
    setFormError(parsed.success ? "" : issueMessages(parsed.error.issues));
    if (parsed.success) await command(`${invoice.id}/manual-lines/${id}/remove`, "Manual line removed.", parsed.data);
  }

  return <>
    <Section title={editable ? "Draft charges" : `Issued Invoice ${invoice.invoiceNumber} charges`}
      actions={editable && <Button disabled={busy} onClick={() => void command(`${invoice.id}/reprice`, "Draft repriced.")}>Reprice draft</Button>}>
      {invoice.bdtPerUsd && <p>{editable ? "Draft Exchange rate" : "Issue date Exchange rate"}: {invoice.bdtPerUsd} BDT per USD
        {invoice.exchangeRateEffectiveDate && `, effective ${invoice.exchangeRateEffectiveDate}`}</p>}
      <DataTable
        caption={`Charges for ${invoice.flightNumber}`}
        columns={chargeColumns(invoice.currency === "USD")}
        state={{ status: "ready", rows: chargeRows }}
        rowKey={(line) => line.key}
        empty={{ title: "No charges" }}
      />
      <dl className={`${styles.plate} surface-ink`} aria-label="Totals">
        <div><dt>Subtotal</dt><dd className="num">{money(pricing.subtotalMinor)}</dd></div>
        <div><dt>VAT</dt><dd className="num">{money(pricing.vatMinor)}</dd></div>
        <div><dt>Total</dt><dd className="num">{money(pricing.totalMinor)}</dd></div>
      </dl>
    </Section>
    {formError && <ErrorState title="Manual line update failed" message={formError} />}
    {editable && <>
      <form onSubmit={addLine} aria-label="Add manual line">
        <fieldset className={screenStyles.fields} disabled={busy}>
          <legend>Add manual line</legend>
          <TextField label="Description" name="description" required maxLength={120} />
          <TextField label="Amount in BDT" name="price" required inputMode="decimal" />
          <TextField label="Reason" name="reason" required maxLength={500} />
          <div><Button type="submit">Add manual line</Button></div>
        </fieldset>
      </form>
    </>}
    {invoice.manualLines.length > 0 && <Section title="Manual line history">
      {invoice.manualLines.map((line) => <div className={screenStyles.cellStack} key={line.id}>
        <p>{line.description}. {line.reason}</p>
        {line.removed ? <p>Removed: {line.removed.reason}</p> :
          editable ? <form className={screenStyles.fields} onSubmit={(event) => void removeLine(event, line.id)}>
            <TextField label="Removal reason" name="reason" required maxLength={500} />
            <div><Button type="submit" disabled={busy} aria-label={`Remove manual line: ${line.description}`}>Remove manual line</Button></div>
          </form> : <p>Included in issued Invoice.</p>}
      </div>)}
    </Section>}
  </>;
}

type ChargeRow = {
  key: string;
  charge: string;
  reason?: string;
  basis: string;
  quantity: string | number;
  rate: string;
  amount: string;
  amountBdt: string;
};

function chargeColumns(usd: boolean): Column<ChargeRow>[] {
  const columns: Column<ChargeRow>[] = [
    { key: "charge", header: "Charge", rowHeader: true, cell: (line) => (
      <span className={screenStyles.cellStack}>
        <span>{line.charge}</span>
        {line.reason && <span className={styles.note}>Reason: {line.reason}</span>}
      </span>
    ) },
    { key: "basis", header: "Basis", cell: (line) => line.basis },
    { key: "quantity", header: "Quantity", numeric: true, cell: (line) => line.quantity },
    { key: "rate", header: "Rate", numeric: true, cell: (line) => line.rate },
  ];
  if (usd) columns.push({ key: "bdt", header: "Amount, BDT", numeric: true, cell: (line) => line.amountBdt });
  columns.push({ key: "amount", header: usd ? "Amount, USD" : "Amount", numeric: true, cell: (line) => line.amount });
  return columns;
}

const basisLabels: Record<string, string> = {
  flat: "Flat", perPassenger: "Per passenger", perCargoKg: "Per kg of cargo",
  per1000KgMtow: "Per 1,000 kg MTOW", perMinute: "Per minute",
  perHour: "Per hour", percentage: "Percentage", perParkingNight: "Per Parking night",
};
