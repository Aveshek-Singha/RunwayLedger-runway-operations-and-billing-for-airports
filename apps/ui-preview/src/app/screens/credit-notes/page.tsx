"use client";

import { useState } from "react";
import { AirportTime, Button, type Column, ConfirmDialog, DataTable, formatAirportTime, formatMoney, MoneyField, RadioGroup, TextField } from "@runwayledger/ui";
import { activeAirport } from "@/mocks/airports";
import { type CreditNote, creditNotes, creditedOn, issuedInvoices } from "@/mocks/invoices";
import { operators } from "@/mocks/registry";
import { DocumentSheet, Facts, FormPanel, Screen, Section, Split } from "@/screens/kit";
import { useNotSent, useRetry, useRows } from "@/screens/preview-state";
import styles from "@/screens/screens.module.css";

const tz = activeAirport.timezone;
const invoice = issuedInvoices.find((item) => item.number === "0041")!;
const operator = operators.find((item) => item.id === invoice.operator.id)!;
const credited = creditedOn(invoice.id);
const remaining = invoice.totalMinor - credited;
const usd = (minor: number) => formatMoney(minor, invoice.currency);

const columns: Column<CreditNote>[] = [
  { key: "number", header: "Credit Note", rowHeader: true, cell: (note) => note.number },
  { key: "issued", header: "Issued", cell: (note) => <AirportTime value={note.issuedAt} timeZone={tz} style="date" /> },
  { key: "amount", header: "Amount", numeric: true, cell: (note) => formatMoney(note.amountMinor, note.currency) },
  { key: "reason", header: "Reason", cell: (note) => note.reason },
];

export default function CreditNotesScreen() {
  const retry = useRetry();
  const notSent = useNotSent();
  const notes = useRows(creditNotes);
  const [kind, setKind] = useState<string | null>("partial");
  const [amount, setAmount] = useState<number | null>(null);
  const [errors, setErrors] = useState<Partial<Record<"amount" | "reason", string>>>({});
  const [confirming, setConfirming] = useState<number | null>(null);

  return (
    <Screen
      title="Credit Notes for Invoice 0041"
      description="A Credit Note reverses all or part of an issued Invoice. It takes the next number in the Airport's Credit Note sequence and never changes. Corrections are a Credit Note followed, if needed, by a new Invoice."
      crumbs={[{ label: "Invoices", href: "/screens/invoices" }, { label: "Invoice 0041", href: "/screens/issued-invoice" }, { label: "Credit Notes" }]}
    >
      <Split
        main={
          <Section title="Issued against Invoice 0041">
            <Facts
              items={[
                ["Invoice total", usd(invoice.totalMinor)],
                ["Credited so far", usd(credited)],
                ["Can still be credited", usd(remaining)],
              ]}
            />
            <DataTable
              caption="Credit Notes on Invoice 0041"
              columns={columns}
              state={notes}
              rowKey={(note) => note.id}
              rowActions={(note) => (
                <Button size="small" aria-label={`Download Credit Note ${note.number} as PDF`} onClick={() => notSent("Download PDF")}>
                  PDF
                </Button>
              )}
              empty={{ title: "No Credit Notes on this Invoice", description: "Its full total can still be credited." }}
              onRetry={retry}
            />
          </Section>
        }
        aside={
          <Section title="Issue a Credit Note" description="Only against an issued Invoice, in its currency.">
            <FormPanel
              label="Issue a Credit Note against Invoice 0041"
              onSubmit={(data) => {
                const next: typeof errors = {};
                const value = kind === "full" ? remaining : amount;
                if (value === null || value <= 0) next.amount = "Enter the amount to credit.";
                else if (value > remaining) next.amount = `The total credited on Invoice 0041 cannot exceed its total of ${usd(invoice.totalMinor)}. ${usd(remaining)} can still be credited.`;
                if (!String(data.get("reason") ?? "").trim()) next.reason = "Say why the Invoice is credited.";
                setErrors(next);
                if (Object.keys(next).length === 0) setConfirming(value);
              }}
              actions={<Button type="submit" variant="primary">Issue Credit Note</Button>}
            >
              <RadioGroup
                legend="Credit"
                name="kind"
                value={kind}
                onChange={(value) => {
                  setKind(value);
                  setErrors({});
                }}
                options={[
                  { value: "full", label: `Everything left: ${usd(remaining)}` },
                  { value: "partial", label: "Part of it" },
                ]}
              />
              {kind === "partial" && <MoneyField label="Amount" currency="USD" name="amountMinor" required error={errors.amount} onValueChange={setAmount} />}
              {kind === "full" && errors.amount && <p className={styles.noteAlert}>{errors.amount}</p>}
              <TextField label="Reason" name="reason" required error={errors.reason} hint="Printed on the Credit Note." />
            </FormPanel>
          </Section>
        }
      />
      <Section title="Credit Note PDF layout" description="Each Credit Note downloads as a PDF that names the Invoice it reverses.">
        <DocumentSheet label="Credit Note 0001">
          <p className={styles.strong}>{activeAirport.name}</p>
          <Facts
            label="Credit Note"
            items={[
              ["Credit Note", creditNotes[0]!.number],
              ["Issued", formatAirportTime(creditNotes[0]!.issuedAt, tz, "date")],
              ["Against Invoice", `0041, issued ${formatAirportTime(invoice.issuedAt!, tz, "date")}`],
              ["To", `${operator.name}, ${operator.billingContact}`],
              ["Amount credited", formatMoney(creditNotes[0]!.amountMinor, "USD")],
              ["Reason", creditNotes[0]!.reason],
            ]}
          />
        </DocumentSheet>
      </Section>
      <ConfirmDialog
        open={confirming !== null}
        title={`Issue a Credit Note for ${confirming === null ? "" : usd(confirming)}?`}
        confirmLabel="Issue Credit Note"
        onCancel={() => setConfirming(null)}
        onConfirm={() => {
          notSent("Issue Credit Note");
          setConfirming(null);
        }}
      >
        <p>It reverses that much of Invoice 0041, takes the next Credit Note number, and can never change.</p>
      </ConfirmDialog>
    </Screen>
  );
}
