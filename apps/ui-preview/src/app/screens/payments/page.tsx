"use client";

import { useState } from "react";
import { type BillingCurrency, recordPaymentSchema } from "@runwayledger/contracts";
import { Button, type Column, DataTable, formatMoney, MoneyField, SelectField, TextField } from "@runwayledger/ui";
import { balanceOf, creditedOn, type Invoice, issuedInvoices, paidOn, type Payment, payments } from "@/mocks/invoices";
import { operators } from "@/mocks/registry";
import { FormPanel, Screen, Section, Split } from "@/screens/kit";
import { useNotSent, useRetry, useRows } from "@/screens/preview-state";

type OperatorBalance = { id: string; name: string; currency: BillingCurrency; issued: number; credited: number; paid: number; balance: number };

const operatorBalances: OperatorBalance[] = operators.map((operator) => {
  const mine = issuedInvoices.filter((invoice) => invoice.operator.id === operator.id);
  const sum = (pick: (invoice: Invoice) => number) => mine.reduce((total, invoice) => total + pick(invoice), 0);
  return {
    id: operator.id,
    name: operator.name,
    currency: operator.billingCurrency,
    issued: sum((invoice) => invoice.totalMinor),
    credited: sum((invoice) => creditedOn(invoice.id)),
    paid: sum((invoice) => paidOn(invoice.id)),
    balance: sum(balanceOf),
  };
});

const money = (pick: (row: OperatorBalance) => number) => (row: OperatorBalance) => formatMoney(pick(row), row.currency);

const operatorColumns: Column<OperatorBalance>[] = [
  { key: "operator", header: "Operator", rowHeader: true, cell: (row) => row.name },
  { key: "issued", header: "Issued", numeric: true, cell: money((row) => row.issued) },
  { key: "credited", header: "Credited", numeric: true, cell: money((row) => row.credited) },
  { key: "paid", header: "Paid", numeric: true, cell: money((row) => row.paid) },
  { key: "balance", header: "Balance", numeric: true, emphasis: true, cell: money((row) => row.balance) },
];

const invoiceColumns: Column<Invoice>[] = [
  { key: "invoice", header: "Invoice", rowHeader: true, cell: (invoice) => invoice.number },
  { key: "operator", header: "Operator", cell: (invoice) => invoice.operator.name },
  { key: "total", header: "Total", numeric: true, cell: (invoice) => formatMoney(invoice.totalMinor, invoice.currency) },
  { key: "credited", header: "Credited", numeric: true, cell: (invoice) => formatMoney(creditedOn(invoice.id), invoice.currency) },
  { key: "paid", header: "Paid", numeric: true, cell: (invoice) => formatMoney(paidOn(invoice.id), invoice.currency) },
  { key: "balance", header: "Balance", numeric: true, emphasis: true, cell: (invoice) => formatMoney(balanceOf(invoice), invoice.currency) },
];

const paymentColumns: Column<Payment>[] = [
  { key: "invoice", header: "Invoice", rowHeader: true, cell: (payment) => payment.invoiceNumber },
  { key: "received", header: "Received on", cell: (payment) => payment.receivedOn },
  { key: "amount", header: "Amount", numeric: true, cell: (payment) => formatMoney(payment.amountMinor, payment.currency) },
  { key: "by", header: "Recorded by", cell: (payment) => payment.recordedBy },
];

const open = issuedInvoices.filter((invoice) => balanceOf(invoice) > 0);

export default function PaymentsScreen() {
  const retry = useRetry();
  const notSent = useNotSent();
  const operatorRows = useRows(operatorBalances);
  const invoiceRows = useRows(issuedInvoices);
  const paymentRows = useRows(payments);
  const [invoiceId, setInvoiceId] = useState(open[0]?.id ?? "");
  const [errors, setErrors] = useState<Partial<Record<"invoice" | "amount" | "method" | "reference", string>>>({});
  const chosen = issuedInvoices.find((invoice) => invoice.id === invoiceId);

  return (
    <Screen title="Payments and balances" description="Payments are recorded against issued Invoices, in the Invoice's own currency. A balance is the total, less Credit Notes and payments; it never goes below zero.">
      <Section title="Operator balances" description="Each Operator in its Billing currency.">
        <DataTable caption="Operator balances" columns={operatorColumns} state={operatorRows} rowKey={(row) => row.id} empty={{ title: "No Operators owe anything", description: "Balances appear once an Invoice is issued." }} onRetry={retry} />
      </Section>
      <Section title="Invoice balances">
        <DataTable
          caption="Invoice balances"
          columns={invoiceColumns}
          state={invoiceRows}
          rowKey={(invoice) => invoice.id}
          rowActions={(invoice) =>
            balanceOf(invoice) > 0 ? (
              <Button size="small" aria-label={`Record a payment on Invoice ${invoice.number}`} onClick={() => { setInvoiceId(invoice.id); document.getElementById("record-payment")?.scrollIntoView(); document.querySelector<HTMLSelectElement>("#record-payment select")?.focus(); }}>
                Record payment
              </Button>
            ) : null
          }
          empty={{ title: "No issued Invoices", description: "Drafts take no payments; issue them first." }}
          onRetry={retry}
        />
      </Section>
      <Split
        main={
          <Section title="Payments recorded">
            <DataTable caption="Payments recorded" columns={paymentColumns} state={paymentRows} rowKey={(payment) => payment.id} empty={{ title: "No payments recorded yet" }} onRetry={retry} />
          </Section>
        }
        aside={
          <Section id="record-payment" title="Record a payment" description="For Finance. A partial payment adds to earlier ones.">
            <FormPanel
              label="Record a payment"
              onSubmit={(data) => {
                const next: typeof errors = {};
                if (!chosen) next.invoice = "Choose the Invoice that was paid.";
                const parsed = recordPaymentSchema.safeParse({
                  amountMinor: Number(data.get("amountMinor")),
                  method: data.get("method"),
                  reference: data.get("reference"),
                });
                if (!parsed.success) {
                  for (const issue of parsed.error.issues) {
                    if (issue.path[0] === "amountMinor") next.amount = "Enter the amount received.";
                    if (issue.path[0] === "method") next.method = "Enter the payment method.";
                    if (issue.path[0] === "reference") next.reference = "Enter the payment reference.";
                  }
                } else if (chosen && parsed.data.amountMinor > balanceOf(chosen)) {
                  next.amount = `A payment cannot exceed the balance of ${formatMoney(balanceOf(chosen), chosen.currency)}.`;
                }
                setErrors(next);
                if (Object.keys(next).length === 0) notSent("Payment");
              }}
              actions={<Button type="submit" variant="primary">Record payment</Button>}
            >
              <SelectField
                label="Invoice"
                name="invoice"
                placeholder="Choose an Invoice"
                value={invoiceId}
                onChange={(event) => setInvoiceId(event.target.value)}
                error={errors.invoice}
                required
                options={open.map((invoice) => ({ value: invoice.id, label: `${invoice.number}, ${invoice.operator.name}, owes ${formatMoney(balanceOf(invoice), invoice.currency)}` }))}
              />
              <MoneyField key={chosen?.currency} label="Amount" currency={chosen?.currency ?? "BDT"} name="amountMinor" required error={errors.amount} />
              <TextField label="Method" name="method" maxLength={80} required error={errors.method} />
              <TextField label="Reference" name="reference" maxLength={160} required error={errors.reference} />
            </FormPanel>
          </Section>
        }
      />
    </Screen>
  );
}
