"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Button, EmptyState, ErrorState, LoadingState, TextField, useToast } from "@runwayledger/ui";
import { Screen, Section } from "../screen";
import {
  addExchangeRateSchema,
  type AddExchangeRateInput,
  AIRPORT_ADMIN_ROLE,
  type ExchangeRate,
  exchangeRateDateSchema,
  isAirportRole,
} from "@runwayledger/contracts";
import { api, issueMessages } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import styles from "../screen.module.css";

export default function ExchangeRatesPage() {
  const session = authClient.useSession();
  const airport = authClient.useActiveOrganization();
  const activeRole = authClient.useActiveMemberRole();
  const role = activeRole.data?.role ?? "";

  return (
    <Screen title="Exchange rates">
      {session.isPending || airport.isPending || activeRole.isPending ? (
        <LoadingState label="Loading Airport access…" />
      ) : session.data && airport.data && isAirportRole(role) && role !== "atc" ? (
        <>
          <div className={styles.meta}>
            <span>{airport.data.name}</span>
            {role === AIRPORT_ADMIN_ROLE && <Link href="/configuration#audit-log">Airport audit log</Link>}
          </div>
          <ExchangeRates key={`${airport.data.id}:${session.data.user.id}`} airportId={airport.data.id} mayAdd={role === "finance"} />
        </>
      ) : (
        <p>Exchange rate screens are available to Finance, Management and Airport Admins at the active Airport.</p>
      )}
    </Screen>
  );
}

function ExchangeRates({ airportId, mayAdd }: { airportId: string; mayAdd: boolean }) {
  const path = `/airports/${airportId}/exchange-rates`;
  const [lookupDate, setLookupDate] = useState("");
  const [result, setResult] = useState<{ date: string; rate: ExchangeRate }>();
  const [saved, setSaved] = useState(false);
  const [requestedDate, setRequestedDate] = useState<string>();
  const [missing, setMissing] = useState(false);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function requestRate(date: string, entry?: AddExchangeRateInput) {
    setBusy(true);
    setError(undefined);
    setResult(undefined);
    setSaved(false);
    setMissing(false);
    setRequestedDate(entry ? undefined : date);
    try {
      const response = entry
        ? await api<ExchangeRate>(path, { method: "POST", body: entry })
        : await api<ExchangeRate>(`${path}?${new URLSearchParams({ date })}`);
      if (!response.ok) {
        setMissing(!entry && response.status === 404);
        setError(response.message);
        return;
      }
      setResult({ date, rate: response.data });
      if (entry) {
        setLookupDate(date);
        setSaved(true);
        toast.show({ title: "Exchange rate added." });
      }
    } catch {
      setError("Could not reach the Exchange rates API.");
    } finally {
      setBusy(false);
    }
  }

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const input = addExchangeRateSchema.safeParse({
      effectiveDate: data.get("effective-date"),
      bdtPerUsd: data.get("bdt-per-usd"),
    });
    if (!input.success) {
      setRequestedDate(undefined);
      setMissing(false);
      setError(issueMessages(input.error.issues));
      return;
    }
    await requestRate(input.data.effectiveDate, input.data);
  }

  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const date = exchangeRateDateSchema.safeParse(lookupDate);
    if (!date.success) {
      setRequestedDate(undefined);
      setMissing(false);
      setError(issueMessages(date.error.issues));
      return;
    }
    await requestRate(date.data);
  }

  return (
    <>
      {mayAdd && (
        <Section title="Add Exchange rate" description="To correct a rate, add a new rate for the same effective date.">
          <form className={styles.form} onSubmit={add}>
            <fieldset disabled={busy} className={styles.fields}>
              <TextField label="Effective date" type="date" name="effective-date" required />
              <TextField label="BDT per USD" type="text" name="bdt-per-usd" inputMode="decimal" required />
            </fieldset>
            <div><Button type="submit" variant="primary" disabled={busy}>Add rate</Button></div>
          </form>
        </Section>
      )}
      <Section title="Look up Exchange rate">
        <form className={styles.form} onSubmit={lookup}>
          <fieldset disabled={busy} className={styles.fields}>
            <TextField label="Lookup date" type="date" value={lookupDate} onChange={(event) => setLookupDate(event.target.value)} required />
          </fieldset>
          <div><Button type="submit" variant={mayAdd ? "secondary" : "primary"} disabled={busy}>Find rate</Button></div>
        </form>
        {busy ? <LoadingState label="Loading Exchange rate…" lines={1} /> : missing ? (
          <EmptyState title="No Exchange rate is in force on this date" description={error} />
        ) : error ? (
          <ErrorState title="Could not load Exchange rate" message={error} onRetry={requestedDate ? () => void requestRate(requestedDate) : undefined} />
        ) : result ? (
          <p role="status">
            {saved && "Exchange rate added. "}
            On {result.date}, 1 USD = {result.rate.bdtPerUsd} BDT (effective from {result.rate.effectiveDate}).
          </p>
        ) : (
          <EmptyState title="Choose a lookup date" description="Find the Exchange rate in force on that date." />
        )}
      </Section>
    </>
  );
}
