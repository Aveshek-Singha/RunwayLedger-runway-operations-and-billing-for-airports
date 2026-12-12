"use client";

import { useState } from "react";
import { Button, ConfirmDialog, MoneyField, TextField } from "@runwayledger/ui";
import { draftArrivalInvoices, type InvoiceLine } from "@/mocks/invoices";
import { FormPanel, Screen, Section, Split } from "@/screens/kit";
import { InvoiceFacts, InvoiceLines, Totals } from "@/screens/invoice-parts";
import { useNotSent, usePreviewState, useRetry, useRows } from "@/screens/preview-state";
import { ErrorState, LoadingState } from "@runwayledger/ui";
import styles from "@/screens/screens.module.css";

const draft = draftArrivalInvoices[0]!;

export default function DraftArrivalScreen() {
  const preview = usePreviewState();
  const retry = useRetry();
  const notSent = useNotSent();
  const lines = useRows(draft.lines);
  const [repricing, setRepricing] = useState(false);
  const [removing, setRemoving] = useState<InvoiceLine | null>(null);
  const [removeReason, setRemoveReason] = useState("");
  const [removeError, setRemoveError] = useState<string>();
  const [errors, setErrors] = useState<Partial<Record<"charge" | "amount" | "reason", string>>>({});

  return (
    <Screen
      title="Draft Invoice for DM 7"
      description="Priced when DM 7 landed, with the Tariff version in force at that moment. Finance reviews it, re-prices it after an ATC correction, and adds or removes manual lines with a reason. Other roles see it and cannot change it."
      crumbs={[{ label: "Invoices", href: "/screens/invoices" }, { label: "Draft, DM 7" }]}
      actions={<Button onClick={() => setRepricing(true)}>Re-price draft</Button>}
    >
      {preview === "loading" ? (
        <LoadingState label="Loading the draft…" lines={6} />
      ) : preview === "error" ? (
        <ErrorState title="Could not load the draft" message="The API did not answer. Check your connection, then retry." onRetry={retry} />
      ) : (
        <>
          <Section title="Lines" description="Landing, holding, priority and emergency charges come from the Tariff; a manual line carries the reason it was added.">
            <InvoiceLines
              invoice={draft}
              state={lines}
              rowActions={(line) =>
                line.manual ? (
                  <Button size="small" aria-label={`Remove the ${line.chargeType} line`} onClick={() => setRemoving(line)}>
                    Remove
                  </Button>
                ) : null
              }
            />
            {preview === "full" && <Totals invoice={draft} />}
          </Section>
          <Split
            main={
              <Section title="Add a manual line">
                <FormPanel
                  label="Add a manual line"
                  description="For a charge the Tariff does not cover. VAT is added at the Airport's rate."
                  onSubmit={(data) => {
                    const next: typeof errors = {};
                    if (!String(data.get("charge") ?? "").trim()) next.charge = "Name the charge.";
                    if (!String(data.get("amountMinor") ?? "")) next.amount = "Enter an amount such as 1,500.00.";
                    if (!String(data.get("reason") ?? "").trim()) next.reason = "Say why the line is added.";
                    setErrors(next);
                    if (Object.keys(next).length === 0) notSent("Manual line");
                  }}
                  actions={<Button type="submit">Add line</Button>}
                >
                  <TextField label="Charge" name="charge" required error={errors.charge} />
                  <MoneyField label="Amount" currency="BDT" name="amountMinor" required error={errors.amount} />
                  <TextField label="Reason" name="reason" required error={errors.reason} />
                </FormPanel>
              </Section>
            }
            aside={
              <Section title="Billing details">
                <InvoiceFacts invoice={draft} />
                <p className={styles.muted}>
                  Pricing DM 7 marked the Tariff version in force from {draft.tariffFrom} as used, so that version can no longer be edited.
                </p>
              </Section>
            }
          />
        </>
      )}
      <ConfirmDialog
        open={repricing}
        title="Re-price the draft for DM 7?"
        confirmLabel="Re-price draft"
        onCancel={() => setRepricing(false)}
        onConfirm={() => {
          notSent("Re-price draft");
          setRepricing(false);
        }}
      >
        <p>Prices DM 7 again from its current values, including the correction to 120 passengers, with the Tariff version in force when it landed.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={removing !== null}
        title={removing ? `Remove the ${removing.chargeType} line?` : ""}
        confirmLabel="Remove line"
        tone="danger"
        error={removeError}
        onCancel={() => {
          setRemoving(null);
          setRemoveReason("");
          setRemoveError(undefined);
        }}
        onConfirm={() => {
          if (!removeReason.trim()) {
            setRemoveError("Say why the line is removed.");
            return;
          }
          notSent("Remove line");
          setRemoving(null);
          setRemoveReason("");
        }}
      >
        <p>The draft&apos;s total drops by the line&apos;s amount and its VAT. The removal and its reason stay on record.</p>
        <TextField label="Reason" value={removeReason} onChange={(event) => setRemoveReason(event.target.value)} required />
      </ConfirmDialog>
    </Screen>
  );
}
