"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import {
  addInvoiceLineSchema, type Airport, type BillingBalances, type DraftInvoice, type InvoicePricing, removeInvoiceLineSchema,
} from "@runwayledger/contracts";
import { api, issueMessages } from "@/lib/api";
import { apiUrl } from "@/lib/api-status";
import { authClient } from "@/lib/auth-client";
import { filterInvoices, type InvoiceFilters } from "./invoice-filters";
import { CreditNotes } from "./credit-notes";
import { formatMinor, parseMinor } from "./invoice-money";
import { balanceLabel, PaymentForm } from "./payments";
import styles from "./invoices.module.css";

/** How each kind of Movement reads on an Invoice. */
const directionLabels = { arrival: "Arrival", departure: "Departure" } as const;

export default function InvoicesPage() {
  const session = authClient.useSession();
  const airport = authClient.useActiveOrganization();
  const role = authClient.useActiveMemberRole();

  return (
    <main className={styles.page}>
      <Link href="/">Home</Link>
      <h1>Invoices</h1>
      {session.isPending || airport.isPending || role.isPending ? <p>Loading Airport access…</p>
        : session.data && airport.data && role.data?.role === "finance"
          ? <InvoiceList key={airport.data.id} airportId={airport.data.id} />
          : <p>Sign in as Finance for the active Airport to view Invoices.</p>}
    </main>
  );
}

function InvoiceList({ airportId }: { airportId: string }) {
  const path = `/airports/${airportId}/invoices`;
  const [rows, setRows] = useState<DraftInvoice[]>();
  const [balances, setBalances] = useState<BillingBalances>();
  const [timezone, setTimezone] = useState("UTC");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [filters, setFilters] = useState<InvoiceFilters>({ status: "all", operatorId: "", from: "", to: "" });

  const refresh = useCallback(async (signal?: AbortSignal) => {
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
      setError("");
    } catch (issue) {
      if (!signal?.aborted) setError(issue instanceof Error ? issue.message : "Could not load Invoices.");
    }
  }, [airportId, path]);

  useEffect(() => {
    const abort = new AbortController();
    void refresh(abort.signal);
    return () => abort.abort();
  }, [refresh]);

  async function command(action: string, notice: string, body?: unknown) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api<unknown>(`${path}/${action}`, { method: "POST", body });
      if (!result.ok) throw new Error(result.message);
      setNotice(notice);
      await refresh();
      return true;
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "Could not update the Invoice.");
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
    <button type="button" disabled={busy} onClick={() => void refresh()}>Refresh Invoices</button>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!!balances?.operators.length && <details className={styles.invoice}>
      <summary>Operator balances</summary>
      <ul>
        {balances.operators.map(({ operatorId, operatorName, currency, balanceMinor }) => (
          <li key={`${operatorId}:${currency}`}>{operatorName} · {balanceLabel(BigInt(balanceMinor), currency)}</li>
        ))}
      </ul>
    </details>}
    <fieldset className={styles.filters} disabled={!rows}>
      <legend>Filter Invoices</legend>
      <label>Status
        <select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.currentTarget.value as InvoiceFilters["status"] })}>
          <option value="all">All statuses</option>
          <option value="pending_pricing">Pending pricing</option>
          <option value="draft">Draft</option>
          <option value="issued">Issued</option>
        </select>
      </label>
      <label>Operator
        <select value={filters.operatorId} onChange={(event) => setFilters({ ...filters, operatorId: event.currentTarget.value })}>
          <option value="">All Operators</option>
          {operators.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <label>From Airport date
        <input type="date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.currentTarget.value })} />
      </label>
      <label>To Airport date
        <input type="date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.currentTarget.value })} />
      </label>
    </fieldset>
    {!rows && !error && <p>Loading Invoices…</p>}
    {rows?.length === 0 && <p>No Invoices yet.</p>}
    {rows && visibleRows?.length === 0 && rows.length > 0 && <p>No Invoices match these filters.</p>}
    {visibleRows?.map((invoice) => {
      const balance = invoiceBalances.get(invoice.id);
      return <details className={styles.invoice} key={invoice.id}>
        <summary>
          {invoice.flightNumber} · {invoice.operatorName} · {directionLabels[invoice.direction]} · {statusLabel(invoice)}
        </summary>
        <p>{invoice.direction === "departure" ? "Departed" : "Landed"}{" "}
          {new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: timezone })
            .format(new Date(invoice.happenedAt))} ({timezone})</p>
        {invoice.status === "issued" && <>
          <p>Invoice number {invoice.invoiceNumber} · Issued {invoice.issuedAt
            ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: timezone })
              .format(new Date(invoice.issuedAt)) : ""}</p>
          <p><a href={apiUrl(`${path}/${invoice.id}/pdf`)}>Download Invoice PDF</a></p>
          {balance !== undefined && <p>{balanceLabel(balance, invoice.currency)}</p>}
          {balance !== undefined && balance > 0 && <PaymentForm currency={invoice.currency} busy={busy}
            record={(input) => command(`${invoice.id}/payments`, "Payment recorded.", input)} />}
        </>}
        {invoice.status === "draft" && <p><button type="button" disabled={busy}
          onClick={() => void command(`${invoice.id}/issue`, "Invoice issued.")}>Issue Invoice</button></p>}
        {invoice.pricing ? <InvoiceDetails invoice={invoice} pricing={invoice.pricing}
          editable={invoice.status === "draft"} busy={busy} command={command} />
          : <p>Waiting for pricing. The {invoice.direction === "departure" ? "departure" : "landing"} is recorded.</p>}
        {invoice.status === "issued" && invoice.pricing &&
          <CreditNotes invoice={invoice} pricing={invoice.pricing} path={`${path}/${invoice.id}/credit-notes`}
            onIssued={refresh} />}
      </details>;
    })}
  </>;
}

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
    {invoice.bdtPerUsd && <p>{editable ? "Draft Exchange rate" : "Issue date Exchange rate"} · {invoice.bdtPerUsd} BDT per USD
      {invoice.exchangeRateEffectiveDate && ` · effective ${invoice.exchangeRateEffectiveDate}`}</p>}
    <div className={styles.scroll}>
      <table>
        <caption>{editable ? "Draft charges" : `Issued Invoice ${invoice.invoiceNumber} charges`} for {invoice.flightNumber}</caption>
        <thead><tr><th>Charge</th><th>Basis</th><th>Quantity</th><th>Rate</th><th>Amount</th></tr></thead>
        <tbody>
          {pricing.lines.map((line, index) => <tr key={index}>
            <td>{line.type}</td><td>{basisLabels[line.basis] ?? line.basis}</td>
            <td>{line.basis === "percentage" ? formatMinor(line.quantity, "BDT") : line.quantity}</td>
            <td>{"minorUnitsBdt" in line.rate ? formatMinor(line.rate.minorUnitsBdt, "BDT")
              : `${line.rate.basisPoints / 100}% ${line.rate.effect}`}</td>
            <td>{money(line.amountMinor)}</td>
          </tr>)}
          {invoice.manualLines.filter((line) => !line.removed).map((line) => <tr key={line.id}>
            <td>{line.description}</td><td>Manual flat charge</td><td>1</td>
            <td>{formatMinor(line.rateMinor, "BDT")}</td><td>{money(line.amountMinor ?? 0)}</td>
          </tr>)}
        </tbody>
        <tfoot>
          <tr><th colSpan={4} scope="row">Subtotal</th><td>{money(pricing.subtotalMinor)}</td></tr>
          <tr><th colSpan={4} scope="row">VAT</th><td>{money(pricing.vatMinor)}</td></tr>
          <tr><th colSpan={4} scope="row">Total</th><td>{money(pricing.totalMinor)}</td></tr>
        </tfoot>
      </table>
    </div>
    {editable && <>
      <p><button type="button" disabled={busy} onClick={() => void command(`${invoice.id}/reprice`, "Draft repriced.")}>
        Reprice draft
      </button></p>
      {formError && <p role="alert">{formError}</p>}
      <form onSubmit={addLine}>
        <fieldset disabled={busy}>
          <legend>Add manual line</legend>
          <label>Description <input name="description" required maxLength={120} /></label>
          <label>Amount in BDT <input name="price" required inputMode="decimal" /></label>
          <label>Reason <input name="reason" required maxLength={500} /></label>
          <button type="submit">Add manual line</button>
        </fieldset>
      </form>
    </>}
    {invoice.manualLines.length > 0 && <section>
      <h2>Manual line history</h2>
      {invoice.manualLines.map((line) => <div key={line.id}>
        <p>{line.description} · {line.reason}</p>
        {line.removed ? <p>Removed · {line.removed.reason}</p> :
          editable ? <form onSubmit={(event) => void removeLine(event, line.id)}>
            <label>Removal reason <input name="reason" required maxLength={500} /></label>
            <button type="submit" disabled={busy}>Remove {line.description}</button>
          </form> : <p>Included in issued Invoice.</p>}
      </div>)}
    </section>}
  </>;
}

function statusLabel(invoice: DraftInvoice): string {
  if (invoice.status === "issued") return `Issued · #${invoice.invoiceNumber}`;
  return invoice.status === "draft" ? "Draft" : "Pending pricing";
}

const basisLabels: Record<string, string> = {
  flat: "Flat", perPassenger: "Per passenger", perCargoKg: "Per kg of cargo",
  per1000KgMtow: "Per 1,000 kg MTOW", perMinute: "Per minute",
  perHour: "Per hour", percentage: "Percentage", perParkingNight: "Per Parking night",
};
