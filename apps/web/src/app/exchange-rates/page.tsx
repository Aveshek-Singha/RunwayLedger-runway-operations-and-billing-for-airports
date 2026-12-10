"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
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
import styles from "../configuration/configuration.module.css";

export default function ExchangeRatesPage() {
  const session = authClient.useSession();
  const airport = authClient.useActiveOrganization();
  const activeRole = authClient.useActiveMemberRole();
  const role = activeRole.data?.role ?? "";

  return (
    <main className={styles.page}>
      <Link href="/">Home</Link>
      <h1>Exchange rates</h1>
      {session.isPending || airport.isPending || activeRole.isPending ? (
        <p>Loading Airport access…</p>
      ) : session.data && airport.data && isAirportRole(role) && role !== "atc" ? (
        <>
          <p>
            {airport.data.name}
            {role === AIRPORT_ADMIN_ROLE && <> · <Link href="/configuration#audit-log">Airport audit log</Link></>}
          </p>
          <ExchangeRates key={`${airport.data.id}:${session.data.user.id}`} airportId={airport.data.id} mayAdd={role === "finance"} />
        </>
      ) : (
        <p>Exchange rate screens are available to Finance, Management and Airport Admins at the active Airport.</p>
      )}
    </main>
  );
}

function ExchangeRates({ airportId, mayAdd }: { airportId: string; mayAdd: boolean }) {
  const path = `/airports/${airportId}/exchange-rates`;
  const [lookupDate, setLookupDate] = useState("");
  const [result, setResult] = useState<{ date: string; rate: ExchangeRate }>();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function requestRate(date: string, entry?: AddExchangeRateInput) {
    setBusy(true);
    setError(undefined);
    setResult(undefined);
    setSaved(false);
    try {
      const response = entry
        ? await api<ExchangeRate>(path, { method: "POST", body: entry })
        : await api<ExchangeRate>(`${path}?${new URLSearchParams({ date })}`);
      if (!response.ok) {
        setError(response.message);
        return;
      }
      setResult({ date, rate: response.data });
      if (entry) {
        setLookupDate(date);
        setSaved(true);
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
      setError(issueMessages(input.error.issues));
      return;
    }
    await requestRate(input.data.effectiveDate, input.data);
  }

  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const date = exchangeRateDateSchema.safeParse(lookupDate);
    if (!date.success) {
      setError(issueMessages(date.error.issues));
      return;
    }
    await requestRate(date.data);
  }

  return (
    <>
      {mayAdd && (
        <section className={styles.section}>
          <h2>Add Exchange rate</h2>
          <p>To correct a rate, add a new rate for the same effective date.</p>
          <form onSubmit={add}>
            <fieldset disabled={busy} className={styles.controls}>
              <label>Effective date <input type="date" name="effective-date" required /></label>
              <label>BDT per USD <input type="text" name="bdt-per-usd" inputMode="decimal" required /></label>
              <button type="submit">Add rate</button>
            </fieldset>
          </form>
        </section>
      )}
      <section className={styles.section}>
        <h2>Look up Exchange rate</h2>
        <form onSubmit={lookup}>
          <fieldset disabled={busy} className={styles.controls}>
            <label>Lookup date <input type="date" value={lookupDate} onChange={(event) => setLookupDate(event.target.value)} required /></label>
            <button type="submit">Find rate</button>
          </fieldset>
        </form>
        {busy && <p role="status">Loading Exchange rate…</p>}
        {error && <p role="alert">{error}</p>}
        {result && (
          <p role="status">
            {saved && "Exchange rate added. "}
            On {result.date}, 1 USD = {result.rate.bdtPerUsd} BDT (effective from {result.rate.effectiveDate}).
          </p>
        )}
      </section>
    </>
  );
}
