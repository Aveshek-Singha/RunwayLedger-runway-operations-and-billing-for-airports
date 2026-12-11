"use client";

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
import { AirportTime, Button, type Column, DataTable, EmptyState, ErrorState, LoadingState, NumberField, SelectField, TextField } from "@runwayledger/ui";
import { api, issueMessages } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { Screen, Section } from "../screen";
import screenStyles from "../screen.module.css";
import styles from "./movements.module.css";

export default function MovementsPage() {
  const session = authClient.useSession();
  const airport = authClient.useActiveOrganization();
  const role = authClient.useActiveMemberRole();

  return (
    <Screen title="Movement history" description="Corrections stay in the history; current values use the latest correction.">
      {session.isPending || airport.isPending || role.isPending ? (
        <LoadingState label="Loading Airport access…" />
      ) : session.data && airport.data && isAirportRole(role.data?.role ?? "") ? (
        <MovementHistoryPage
          key={`${airport.data.id}:${session.data.user.id}`}
          airportId={airport.data.id}
          canCorrect={role.data?.role === "atc"}
        />
      ) : (
        <p>Sign in with an Airport role to view Movement history.</p>
      )}
    </Screen>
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
  const [loadError, setLoadError] = useState<string>();
  const [historyError, setHistoryError] = useState<string>();
  const [correctionError, setCorrectionError] = useState<string>();
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [historyAttempt, setHistoryAttempt] = useState(0);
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
        setLoadError(undefined);
      })
      .catch((issue: unknown) => { if (active) setLoadError(issue instanceof Error ? issue.message : "Could not load Movements"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [path, loadAttempt]);

  useEffect(() => {
    if (!selectedId) {
      setHistory(undefined);
      return;
    }
    let active = true;
    void read<MovementHistoryView>(`${path}/movements/${selectedId}/history`)
      .then((view) => { if (active) setHistory(view); })
      .catch((issue: unknown) => { if (active) setHistoryError(issue instanceof Error ? issue.message : "Could not load Movement history"); });
    return () => { active = false; };
  }, [path, selectedId, historyAttempt]);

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
      setCorrectionError(issueMessages(parsed.error.issues));
      return;
    }

    setBusy(true);
    setCorrectionError(undefined);
    try {
      const response = await api<MovementHistoryView>(`${path}/movements/${selectedId}/corrections`, {
        method: "POST", body: parsed.data,
      });
      if (!response.ok) {
        setCorrectionError(response.message);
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
      setCorrectionError(issue instanceof Error ? issue.message : "Could not record correction");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingState label="Loading Movements…" />;
  if (loadError) {
    return <ErrorState title="Could not load Movements" message={loadError} onRetry={() => {
      setLoadError(undefined);
      setLoading(true);
      setLoadAttempt((attempt) => attempt + 1);
    }} />;
  }
  if (movements.length === 0) return <EmptyState title="No Movements recorded for this Airport yet." />;

  return (
    <>
      <SelectField label="Movement" className={styles.selector} value={selectedId} onChange={(event) => {
        setSelectedId(event.target.value);
        setHistory(undefined);
        setHistoryError(undefined);
        setCorrectionError(undefined);
        setNotice(undefined);
      }} options={movements.map((movement) => ({
        value: movement.movementId,
        label: `${movement.direction === "arrival" ? "Arrival" : "Departure"}, ${movement.flightNumber}, ${stateLabel(movement.latestState)}`,
      }))} />
      {selected && (
        <div className={canCorrect && (hasPassengers || hasCargo) ? styles.split : screenStyles.stack}>
          <div className={screenStyles.stack}>
            <Section title={`${selected.direction === "arrival" ? "Arrival" : "Departure"}, ${selected.flightNumber}`} id="selected-movement">
              <dl className={styles.facts}>
                <div><dt>Passengers</dt><dd>{history?.passengers ?? selected.passengers ?? "—"}</dd></div>
                <div><dt>Cargo kg</dt><dd>{history?.cargoKg ?? selected.cargoKg ?? "—"}</dd></div>
                <div><dt>Current state</dt><dd>{stateLabel(latestState?.state ?? selected.latestState)}</dd></div>
              </dl>
            </Section>
            <section className={screenStyles.section} aria-labelledby="events-heading">
              <h2 id="events-heading" className={screenStyles.sectionTitle}>History</h2>
              <DataTable
                caption={`${selected.flightNumber} history`}
                className={styles.history}
                columns={historyColumns(timezone)}
                state={historyError ? { status: "error", message: historyError } : history
                  ? { status: "ready", rows: history.events }
                  : { status: "loading" }}
                rowKey={(entry) => String(entry.sequence)}
                empty={{ title: "No entries yet" }}
                errorTitle="Could not load Movement history"
                onRetry={() => {
                  setHistoryError(undefined);
                  setHistoryAttempt((attempt) => attempt + 1);
                }}
              />
            </section>
          </div>
          {canCorrect && (hasPassengers || hasCargo) && (
            <Section title="Correct Movement details" id="correct-movement">
              <form className={screenStyles.form} aria-labelledby="correct-movement-title" onSubmit={submitCorrection}>
                <SelectField label="Field" value={field} onChange={(event) => setField(event.target.value as "passengers" | "cargoKg")}
                  options={correctionFields.filter(({ value }) => value === "passengers" ? hasPassengers : hasCargo)} />
                <NumberField label="Correct value" min="0" step={field === "passengers" ? "1" : "any"} required
                  value={newValue} onChange={(event) => setNewValue(event.target.value)} />
                <TextField label="Reason" maxLength={500} required value={reason} onChange={(event) => setReason(event.target.value)} />
                {correctionError && <ErrorState title="Correction not recorded" message={correctionError} />}
                {notice && <p role="status">{notice}</p>}
                <div><Button type="submit" variant="primary" busy={busy} disabled={busy}>{busy ? "Recording…" : "Record correction"}</Button></div>
              </form>
            </Section>
          )}
        </div>
      )}
    </>
  );
}

const correctionFields = [
  { value: "passengers", label: "Passengers" },
  { value: "cargoKg", label: "Cargo kg" },
];

function stateLabel(state: string): string {
  return ARRIVAL_STATE_LABELS[state as keyof typeof ARRIVAL_STATE_LABELS]
    ?? DEPARTURE_STATE_LABELS[state as keyof typeof DEPARTURE_STATE_LABELS]
    ?? state;
}

function historyColumns(timezone: string): Column<MovementHistoryEvent>[] {
  return [
    { key: "sequence", header: "Entry", numeric: true, cell: (event) => event.sequence },
    { key: "when", header: "When", cell: (event) => <AirportTime value={event.occurredAt} timeZone={timezone} /> },
    { key: "what", header: "What", rowHeader: true, cell: (event) => event.type === "correction"
      ? `Corrected ${event.field === "passengers" ? "passengers" : "cargo kg"}`
      : stateLabel(event.state) },
    { key: "detail", header: "Detail", cell: (event) => <span className={screenStyles.wrap}>{historyDetail(event)}</span> },
    { key: "by", header: "Recorded by", cell: (event) => <span className={screenStyles.wrap}>{event.actorId}</span> },
  ];
}

function historyDetail(event: MovementHistoryEvent): string {
  if (event.type === "correction") return `${event.oldValue} → ${event.newValue}. ${event.reason}`;
  return [event.delayReason && DELAY_REASON_LABELS[event.delayReason],
    event.runway && `Runway ${event.runway.designator}`, event.stand && `Stand ${event.stand.designator}`]
    .filter(Boolean).join(", ");
}
