"use client";

import Link from "next/link";
import { Button, ErrorState, formatAirportTime, LoadingState } from "@runwayledger/ui";
import { activeAirport } from "@/mocks/airports";
import { issuedInvoices } from "@/mocks/invoices";
import { operators } from "@/mocks/registry";
import { DocumentSheet, Facts, Screen, Section } from "@/screens/kit";
import { InvoiceFacts, InvoiceLines, Totals } from "@/screens/invoice-parts";
import { useNotSent, usePreviewState, useRetry } from "@/screens/preview-state";
import styles from "@/screens/screens.module.css";

const tz = activeAirport.timezone;
const invoice = issuedInvoices.find((item) => item.number === "0041")!;
const operator = operators.find((item) => item.id === invoice.operator.id)!;

export default function IssuedInvoiceScreen() {
  const preview = usePreviewState();
  const retry = useRetry();
  const notSent = useNotSent();

  return (
    <Screen
      title="Invoice 0041"
      description="Issued: its number is final and nothing on it can change. It keeps the Tariff version, Exchange rate and MTOW it was priced on."
      crumbs={[{ label: "Invoices", href: "/screens/invoices" }, { label: "Invoice 0041" }]}
      actions={<Button variant="primary" onClick={() => notSent("Download PDF")}>Download PDF</Button>}
    >
      {preview === "loading" ? (
        <LoadingState label="Loading Invoice 0041…" lines={6} />
      ) : preview === "error" ? (
        <ErrorState title="Could not load Invoice 0041" message="The API did not answer. Check your connection, then retry." onRetry={retry} />
      ) : (
        <>
          <Section title="Lines" description="Priced in BDT on the Tariff, then converted at the Exchange rate in force on the issue date.">
            <InvoiceLines invoice={invoice} />
            <Totals invoice={invoice} />
          </Section>
          <Section title="Billing details">
            <InvoiceFacts invoice={invoice} issuedAt={invoice.issuedAt} />
            <p className={styles.muted}>
              To correct it, issue a <Link href="/screens/credit-notes">Credit Note</Link> and, if needed, a new Invoice.
            </p>
          </Section>
          <Section title="PDF layout" description="What Download PDF produces: lines, VAT, totals, the currency and the rate.">
            <DocumentSheet label="Invoice 0041">
              <div className={styles.inline}>
                <div className={styles.stack}>
                  <p className={styles.strong}>{activeAirport.name}</p>
                  <p>{activeAirport.icaoCode} / {activeAirport.iataCode}</p>
                </div>
              </div>
              <Facts
                label="Invoice"
                items={[
                  ["Invoice", "0041"],
                  ["Issued", formatAirportTime(invoice.issuedAt!, tz, "date")],
                  ["Bill to", `${operator.name}, ${operator.billingContact}`],
                  ["Movement", `${invoice.flightNumber} arrival, ${formatAirportTime(invoice.movementAt, tz, "datetime")}`],
                  ["Aircraft", `${invoice.registration}, MTOW ${invoice.mtowKg.toLocaleString("en-GB")} kg`],
                  ["Currency", `USD at 1 USD = ${invoice.exchangeRate!.bdtPerUsd} BDT, rate from ${invoice.exchangeRate!.effectiveDate}`],
                ]}
              />
              <InvoiceLines invoice={invoice} caption="Invoice 0041 lines, as printed" />
              <Totals invoice={invoice} print />
              <p className={styles.muted}>Tariff version in force from {invoice.tariffFrom}. VAT at the Airport&apos;s rate of {invoice.vatBps / 100}%.</p>
            </DocumentSheet>
          </Section>
        </>
      )}
    </Screen>
  );
}
