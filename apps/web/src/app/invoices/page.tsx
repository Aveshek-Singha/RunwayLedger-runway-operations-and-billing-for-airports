"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import {
  addInvoiceLineSchema, type Airport, type DraftInvoice, type InvoicePricing, removeInvoiceLineSchema,
} from "@runwayledger/contracts";
import { api, issueMessages } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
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
  const [timezone, setTimezone] = useState("UTC");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const [invoices, airport] = await Promise.all([
        api<DraftInvoice[]>(path), api<Airport>(`/airports/${airportId}`),
      ]);
      if (!invoices.ok) throw new Error(invoices.message);
      if (!airport.ok) throw new Error(airport.message);
      if (signal?.aborted) return;
      setRows(invoices.data);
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
      setError(issue instanceof Error ? issue.message : "Could not update the draft Invoice.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" disabled={busy} onClick={() => void refresh()}>Refresh Invoices</button>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!rows && !error && <p>Loading Invoices…</p>}
    {rows?.length === 0 && <p>No Invoices yet.</p>}
    {rows?.map((invoice) => (
      <details className={styles.invoice} key={invoice.id}>
        <summary>
          {invoice.flightNumber} · {invoice.operatorName} · {directionLabels[invoice.direction]} · {invoice.status === "draft" ? "Draft" : "Pending pricing"}
        </summary>
        <p>{invoice.direction === "departure" ? "Departed" : "Landed"}{" "}
          {new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: timezone })
            .format(new Date(invoice.happenedAt))} ({timezone})</p>
        {invoice.pricing ? <Draft invoice={invoice} pricing={invoice.pricing} busy={busy} command={command} />
          : <p>Waiting for pricing. The {invoice.direction === "departure" ? "departure" : "landing"} is recorded.</p>}
      </details>
    ))}
  </>;
}

type Command = (path: string, notice: string, body?: unknown) => Promise<boolean>;

function Draft({ invoice, pricing, busy, command }: {
  invoice: DraftInvoice;
  pricing: InvoicePricing;
  busy: boolean;
  command: Command;
}) {
  const [formError, setFormError] = useState("");
  const money = (amount: number) => formatMinor(amount, invoice.currency);

  async function addLine(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const price = String(values.get("price") ?? "").trim();
    const [whole, fraction = ""] = price.split(".");
    const rateMinor = /^\d+(?:\.\d{1,2})?$/.test(price) ? Number(whole + fraction.padEnd(2, "0")) : NaN;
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
    {invoice.bdtPerUsd && <p>Draft Exchange rate · {invoice.bdtPerUsd} BDT per USD</p>}
    <div className={styles.scroll}>
      <table>
        <caption>Draft charges for {invoice.flightNumber}</caption>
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
    {invoice.manualLines.length > 0 && <section>
      <h2>Manual line history</h2>
      {invoice.manualLines.map((line) => <div key={line.id}>
        <p>{line.description} · {line.reason}</p>
        {line.removed ? <p>Removed · {line.removed.reason}</p> :
          <form onSubmit={(event) => void removeLine(event, line.id)}>
            <label>Removal reason <input name="reason" required maxLength={500} /></label>
            <button type="submit" disabled={busy}>Remove {line.description}</button>
          </form>}
      </div>)}
    </section>}
  </>;
}

const basisLabels: Record<string, string> = {
  flat: "Flat", perPassenger: "Per passenger", perCargoKg: "Per kg of cargo",
  per1000KgMtow: "Per 1,000 kg MTOW", perMinute: "Per minute",
  perHour: "Per hour", percentage: "Percentage", perParkingNight: "Per Parking night",
};

function formatMinor(amount: number, currency: string): string {
  const minor = BigInt(Math.abs(amount));
  return `${currency} ${amount < 0 ? "-" : ""}${(minor / 100n).toLocaleString()}.${String(minor % 100n).padStart(2, "0")}`;
}
