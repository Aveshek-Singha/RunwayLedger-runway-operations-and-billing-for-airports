"use client";

import Link from "next/link";
import { useState } from "react";
import { addExchangeRateSchema } from "@runwayledger/contracts";
import { Button, EmptyState, ErrorState, LoadingState, TextField } from "@runwayledger/ui";
import { exchangeRates } from "@/mocks/billing";
import { AirportMeta, FormPanel, Screen, Section, Split } from "@/screens/kit";
import { useNotSent, usePreviewState, useRetry } from "@/screens/preview-state";
import styles from "@/screens/screens.module.css";

const longDate = (iso: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

/** The rate in force on a date: the latest one effective on or before it. */
function inForce(date: string) {
  return [...exchangeRates].sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate)).find((rate) => rate.effectiveDate <= date);
}

export default function ExchangeRatesScreen() {
  const preview = usePreviewState();
  const retry = useRetry();
  const notSent = useNotSent();
  const [errors, setErrors] = useState<Partial<Record<"effectiveDate" | "bdtPerUsd", string>>>({});
  const [lookupDate, setLookupDate] = useState("2026-12-10");
  const [shownDate, setShownDate] = useState("2026-12-10");
  const rate = inForce(shownDate);

  return (
    <Screen
      title="Exchange rates"
      description="Dated USD to BDT rates that Finance enters. A USD Invoice keeps the rate in force on the day it was issued."
      meta={<AirportMeta extra={<Link href="/screens/configuration#audit-log">Airport audit log</Link>} />}
    >
      <Split
        main={
          <Section title="Look up Exchange rate" description="The rate in force on a date is the latest one effective on or before it.">
            <form
              className={styles.inline}
              aria-label="Look up Exchange rate"
              onSubmit={(event) => {
                event.preventDefault();
                setShownDate(lookupDate);
              }}
            >
              <TextField label="Lookup date" type="date" value={lookupDate} onChange={(event) => setLookupDate(event.target.value)} required />
              <Button type="submit">Find rate</Button>
            </form>
            {preview === "loading" ? (
              <LoadingState label="Loading Exchange rate…" lines={1} />
            ) : preview === "error" ? (
              <ErrorState title="Could not reach the Exchange rates API" message="Check your connection, then retry." onRetry={retry} />
            ) : preview === "empty" || !rate ? (
              <EmptyState title={`No Exchange rate is in force on ${longDate(shownDate)}`} description="A USD Invoice cannot be issued on that date until Finance adds a rate." />
            ) : (
              <p role="status" className={styles.strong}>
                On {longDate(shownDate)}, 1 USD = {rate.bdtPerUsd} BDT (effective from {longDate(rate.effectiveDate)}).
              </p>
            )}
          </Section>
        }
        aside={
          <Section title="Add Exchange rate" description="For Finance. To correct a rate, add a new rate for the same effective date.">
            <FormPanel
              label="Add Exchange rate"
              onSubmit={(data) => {
                const parsed = addExchangeRateSchema.safeParse({ effectiveDate: data.get("effective-date"), bdtPerUsd: data.get("bdt-per-usd") });
                const next: typeof errors = {};
                if (!parsed.success) {
                  for (const issue of parsed.error.issues) {
                    if (issue.path[0] === "effectiveDate") next.effectiveDate = "Enter the date the rate takes effect.";
                    if (issue.path[0] === "bdtPerUsd") next.bdtPerUsd = `${issue.message}, such as 120.00.`;
                  }
                }
                setErrors(next);
                if (parsed.success) notSent("Add rate");
              }}
              actions={<Button type="submit" variant="primary">Add rate</Button>}
            >
              <TextField label="Effective date" name="effective-date" type="date" required error={errors.effectiveDate} />
              <TextField label="BDT per USD" name="bdt-per-usd" inputMode="decimal" required error={errors.bdtPerUsd} />
            </FormPanel>
          </Section>
        }
      />
    </Screen>
  );
}
