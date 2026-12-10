"use client";

import type { ReactNode } from "react";
import { AirportTime, type Column, type DataState, DataTable, formatMoney, StatusBadge } from "@runwayledger/ui";
import { activeAirport } from "@/mocks/airports";
import type { Invoice, InvoiceLine } from "@/mocks/invoices";
import { Facts } from "./kit";
import styles from "./screens.module.css";

const tz = activeAirport.timezone;

export function lineColumns(invoice: Invoice): Column<InvoiceLine>[] {
  const usd = invoice.currency === "USD";
  return [
    {
      key: "charge",
      header: "Charge",
      rowHeader: true,
      cell: (line) =>
        line.manual ? (
          <span className={styles.cellStack}>
            <span>{line.chargeType}</span>
            <span className={styles.muted}>Reason: {line.manual.reason}</span>
          </span>
        ) : (
          line.chargeType
        ),
    },
    { key: "basis", header: "Basis", cell: (line) => (line.manual ? "Manual line" : line.basis) },
    { key: "quantity", header: "Quantity", numeric: true, cell: (line) => `${line.quantity.toLocaleString("en-GB")} ${line.unit}` },
    { key: "rate", header: "Rate", numeric: true, cell: (line) => formatMoney(line.rateMinor, "BDT") },
    { key: "amount", header: usd ? "Amount, BDT" : "Amount", numeric: true, cell: (line) => formatMoney(line.amountBdtMinor, "BDT") },
    ...(usd ? [{ key: "usd", header: "Amount, USD", numeric: true, cell: (line: InvoiceLine) => formatMoney(line.amountMinor, "USD") }] : []),
  ];
}

export function InvoiceLines({ invoice, state, rowActions, caption }: { invoice: Invoice; state?: DataState<InvoiceLine>; rowActions?: (line: InvoiceLine) => ReactNode; caption?: string }) {
  return (
    <DataTable
      caption={caption ?? `Lines on ${invoice.number ? `Invoice ${invoice.number}` : `the draft for ${invoice.flightNumber}`}`}
      columns={lineColumns(invoice)}
      state={state ?? { status: "ready", rows: invoice.lines }}
      rowKey={(line) => line.id}
      rowActions={rowActions}
      empty={{ title: "No lines on this draft", description: "Re-price the draft to rebuild its lines from the Tariff version." }}
    />
  );
}

/** The plate on screen; the PDF sheet prints the same figures without it. */
export function Totals({ invoice, print = false }: { invoice: Invoice; print?: boolean }) {
  const rows: [string, number][] = [
    ["Subtotal", invoice.subtotalMinor],
    [`VAT at ${invoice.vatBps / 100}%`, invoice.vatMinor],
  ];
  return (
    <dl className={print ? styles.totals : `${styles.totals} ${styles.plate} surface-ink`} aria-label="Totals">
      {rows.map(([label, minor]) => (
        <div key={label} className={styles.totalRow}>
          <dt>{label}</dt>
          <dd className="num">{formatMoney(minor, invoice.currency)}</dd>
        </div>
      ))}
      <div className={styles.totalRow}>
        <dt>Total</dt>
        <dd className="num">{formatMoney(invoice.totalMinor, invoice.currency)}</dd>
      </div>
    </dl>
  );
}

export function InvoiceFacts({ invoice, issuedAt }: { invoice: Invoice; issuedAt?: string | null }) {
  return (
    <Facts
      label={`${invoice.flightNumber} billing details`}
      items={[
        ["Status", <StatusBadge key="status" kind="invoice" state={invoice.status} />],
        ...(issuedAt ? ([["Issued", <AirportTime key="issued" value={issuedAt} timeZone={tz} />]] as [string, ReactNode][]) : []),
        ["Operator", invoice.operator.name],
        ["Movement", `${invoice.flightNumber}, ${invoice.direction}`],
        [invoice.direction === "arrival" ? "Landed" : "Departed", <AirportTime key="at" value={invoice.movementAt} timeZone={tz} />],
        ["Aircraft and MTOW", `${invoice.registration}, ${invoice.mtowKg.toLocaleString("en-GB")} kg`],
        ["Billing currency", invoice.currency],
        ["Tariff version", `In force from ${invoice.tariffFrom}`],
        ...(invoice.exchangeRate
          ? ([[invoice.status === "draft" ? "Exchange rate in force" : "Exchange rate used", `1 USD = ${invoice.exchangeRate.bdtPerUsd} BDT, from ${invoice.exchangeRate.effectiveDate}`]] as [string, ReactNode][])
          : []),
      ]}
    />
  );
}
