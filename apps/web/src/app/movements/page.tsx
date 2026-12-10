"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";
import {
  type Airport,
  ARRIVAL_STATE_LABELS,
  correctMovementSchema,
  DELAY_REASON_LABELS,
  DEPARTURE_STATE_LABELS,
  type MovementHistoryEvent,
  type MovementHistoryView,
  type MovementSummary,
  isAirportRole,
} from "@runwayledger/contracts";
import { api, issueMessages } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import styles from "./movements.module.css";

export default function MovementsPage() {
  const session = authClient.useSession();
  const airport = authClient.useActiveOrganization();
  const role = authClient.useActiveMemberRole();

  return (
    <main className={styles.page}>
      <Link href="/">Home</Link>
      <h1>Movement history</h1>
      {session.isPending || airport.isPending || role.isPending ? (
        <p>Loading Airport access…</p>
      ) : session.data && airport.data && isAirportRole(role.data?.role ?? "") ? (
        <MovementHistoryPage
          key={`${airport.data.id}:${session.data.user.id}`}
          airportId={airport.data.id}
          canCorrect={role.data?.role === "atc"}
        />
      ) : (
        <p>Sign in with an Airport role to view Movement history.</p>
      )}
    </main>
  );
}

async function read<T>(path: string): Promise<T> {
  const response = await api<T>(path);
  if (!response.ok) throw new Error(response.message);
  return response.data;
}

function MovementHistoryPage({ airportId, canCorrect }: { airportId: string; canCorrect: boolean }) {
  const path = `/airports/${airportId}`;
  const [movements, setMovements] = useState<MovementSummary[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [history, setHistory] = useState<MovementHistoryView>();
  const [timezone, setTimezone] = useState("UTC");
  const [field, setField] = useState<"passengers" | "cargoKg">("passengers");
  const [newValue, setNewValue] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();

  useEffect(() => {
    let active = true;
    setLoading(true);
    void Promise.all([read<MovementSummary[]>(`${path}/movements`), read<Airport>(path)])
      .then(([items, airport]) => {
        if (!active) return;
        setMovements(items);
        setTimezone(airport.timezone);
        setSelectedId((selected) => items.some(({ movementId }) => movementId === selected)
          ? selected : items[0]?.movementId ?? "");
        setError(undefined);
      })
      .catch((issue: unknown) => { if (active) setError(issue instanceof Error ? issue.message : "Could not load Movements"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [path]);

  useEffect(() => {
    if (!selectedId) {
      setHistory(undefined);
      return;
    }
    let active = true;
    void read<MovementHistoryView>(`${path}/movements/${selectedId}/history`)
      .then((view) => { if (active) setHistory(view); })
      .catch((issue: unknown) => { if (active) setError(issue instanceof Error ? issue.message : "Could not load Movement history"); });
    return () => { active = false; };
  }, [path, selectedId]);

  useEffect(() => {
    if (!history) return;
    if (history.passengers !== null) {
      setField("passengers");
      setNewValue(String(history.passengers));
    } else if (history.cargoKg !== null) {
      setField("cargoKg");
      setNewValue(String(history.cargoKg));
    }
  }, [history]);

  const selected = movements.find(({ movementId }) => movementId === selectedId);
  const latestState = history && [...history.events].reverse().find((event) => event.type === "state");
  const hasPassengers = (history?.passengers ?? selected?.passengers) !== null
    && (history?.passengers ?? selected?.passengers) !== undefined;
  const hasCargo = (history?.cargoKg ?? selected?.cargoKg) !== null
    && (history?.cargoKg ?? selected?.cargoKg) !== undefined;

  async function submitCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedId) return;
    setNotice(undefined);
    const parsed = correctMovementSchema.safeParse({
      field,
      newValue: newValue.trim() === "" ? Number.NaN : Number(newValue),
      reason,
    });
    if (!parsed.success) {
      setError(issueMessages(parsed.error.issues));
      return;
    }

    setBusy(true);
    setError(undefined);
    try {
      const response = await api<MovementHistoryView>(`${path}/movements/${selectedId}/corrections`, {
        method: "POST", body: parsed.data,
      });
      if (!response.ok) {
        setError(response.message);
        return;
      }
      setHistory(response.data);
      const state = [...response.data.events].reverse().find((item) => item.type === "state");
      setMovements((items) => items.map((item) => item.movementId === selectedId ? {
        ...item,
        passengers: response.data.passengers,
        cargoKg: response.data.cargoKg,
        latestState: state?.state ?? item.latestState,
        latestStateAt: state?.occurredAt ?? item.latestStateAt,
      } : item));
      setNewValue(String(parsed.data.newValue));
      setReason("");
      setNotice("Correction recorded in Movement history.");
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "Could not record correction");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p>Corrections stay in the history; current values use the latest correction.</p>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {loading ? <p>Loading Movements…</p> : movements.length === 0 ? <p>No Movements recorded for this Airport yet.</p> : (
        <>
          <label className={styles.selector}>Movement
            <select value={selectedId} onChange={(event) => {
              setSelectedId(event.target.value); setHistory(undefined); setError(undefined); setNotice(undefined);
            }}>
              {movements.map((movement) => (
                <option key={movement.movementId} value={movement.movementId}>
                  {movement.direction === "arrival" ? "Arrival" : "Departure"} · {movement.flightNumber} · {stateLabel(movement.latestState)}
                </option>
              ))}
            </select>
          </label>
          {selected && <section className={styles.movement} aria-label="Selected Movement">
            <h2>{selected.direction === "arrival" ? "Arrival" : "Departure"} · {selected.flightNumber}</h2>
            <p>Passengers: {history?.passengers ?? selected.passengers ?? "—"} · Cargo kg: {history?.cargoKg ?? selected.cargoKg ?? "—"}</p>
            <p>Current state: {stateLabel(latestState?.state ?? selected.latestState)}</p>
          </section>}
          {canCorrect && selected && (hasPassengers || hasCargo) && (
            <form className={styles.correction} onSubmit={submitCorrection}>
              <h2>Correct Movement details</h2>
              <label>Field
                <select value={field} onChange={(event) => setField(event.target.value as "passengers" | "cargoKg")}>
                  {hasPassengers && <option value="passengers">Passengers</option>}
                  {hasCargo && <option value="cargoKg">Cargo kg</option>}
                </select>
              </label>
              <label>Correct value
                <input
                  type="number" min="0" step={field === "passengers" ? "1" : "any"} required
                  value={newValue} onChange={(event) => setNewValue(event.target.value)}
                />
              </label>
              <label>Reason
                <input maxLength={500} required value={reason} onChange={(event) => setReason(event.target.value)} />
              </label>
              <button type="submit" disabled={busy}>{busy ? "Recording…" : "Record correction"}</button>
            </form>
          )}
          {history && <section className={styles.history} aria-labelledby="events-heading">
            <h2 id="events-heading">History</h2>
            <ol>
              {history.events.map((item) => <li key={item.sequence}>
                <HistoryEvent event={item} timezone={timezone} />
              </li>)}
            </ol>
          </section>}
        </>
      )}
    </>
  );
}

function stateLabel(state: string): string {
  return ARRIVAL_STATE_LABELS[state as keyof typeof ARRIVAL_STATE_LABELS]
    ?? DEPARTURE_STATE_LABELS[state as keyof typeof DEPARTURE_STATE_LABELS]
    ?? state;
}

function HistoryEvent({ event, timezone }: { event: MovementHistoryEvent; timezone: string }) {
  const time = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: timezone })
    .format(new Date(event.occurredAt));
  const description = event.type === "correction"
    ? `Corrected ${event.field === "passengers" ? "passengers" : "cargo kg"}: ${event.oldValue} → ${event.newValue}. ${event.reason}`
    : [stateLabel(event.state), event.delayReason ? DELAY_REASON_LABELS[event.delayReason] : null,
      event.runway ? `Runway ${event.runway.designator}` : null, event.stand ? `Stand ${event.stand.designator}` : null]
      .filter(Boolean).join(" · ");

  return (
    <>
      <p>{description}</p>
      <p><time dateTime={event.occurredAt}>{time}</time> · Recorded by {event.actorId}</p>
    </>
  );
}
