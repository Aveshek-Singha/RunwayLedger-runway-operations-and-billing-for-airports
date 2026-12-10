"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";
import {
  type Arrival,
  type ArrivalOptions,
  ARRIVAL_STATE_LABELS,
  assignStandSchema,
  clearToLandSchema,
  requestLandingSchema,
} from "@runwayledger/contracts";
import { api, issueMessages } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import styles from "./arrivals.module.css";

export default function ArrivalsPage() {
  const session = authClient.useSession();
  const airport = authClient.useActiveOrganization();
  const role = authClient.useActiveMemberRole();

  return (
    <main className={styles.page}>
      <Link href="/">Home</Link>
      <h1>Arrivals</h1>
      {session.isPending || airport.isPending || role.isPending ? (
        <p>Loading Airport access…</p>
      ) : session.data && airport.data && role.data?.role === "atc" ? (
        <Arrivals key={`${airport.data.id}:${session.data.user.id}`} airportId={airport.data.id} airportName={airport.data.name} />
      ) : (
        <p>Only ATC can record Arrivals at the active Airport.</p>
      )}
    </main>
  );
}

type Board = { arrivals: Arrival[]; options: ArrivalOptions };
type RecordStep = (action: string, body?: object) => Promise<boolean>;

async function read<T>(path: string): Promise<T> {
  const response = await api<T>(path);
  if (!response.ok) throw new Error(response.message);
  return response.data;
}

async function readBoard(path: string): Promise<Board> {
  const [arrivals, options] = await Promise.all([read<Arrival[]>(path), read<ArrivalOptions>(`${path}/options`)]);
  return { arrivals, options };
}

function Arrivals({ airportId, airportName }: { airportId: string; airportName: string }) {
  const path = `/airports/${airportId}/arrivals`;
  const [board, setBoard] = useState<Board>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    void readBoard(path).then((data) => {
      if (!cancelled) setBoard(data);
    }).catch((cause: unknown) => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : "Could not load Arrivals.");
    });
    return () => { cancelled = true; };
  }, [path]);

  async function refresh() {
    setBusy(true);
    setError(undefined);
    try {
      setBoard(await readBoard(path));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not refresh Arrivals.");
    } finally {
      setBusy(false);
    }
  }

  const record: RecordStep = async (action, body) => {
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const response = await api<Arrival>(`${path}/${action}`, { method: "POST", body });
      if (!response.ok) {
        setError(response.message);
        return false;
      }
      const arrival = response.data;
      const state = arrival.latestEntry.state;
      setNotice(`${arrival.flightNumber} · ${ARRIVAL_STATE_LABELS[state]}`);
      setBoard((current) => {
        if (!current) return current;
        const others = current.arrivals.filter((row) => row.id !== arrival.id);
        return { ...current, arrivals: state === "on_stand" ? others : [arrival, ...others] };
      });
      try {
        setBoard(await readBoard(path));
      } catch {
        setError("The step was recorded. Refresh Arrivals for the latest options.");
      }
      return true;
    } catch {
      setError("Could not confirm the step. Refresh Arrivals before retrying.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!board) {
    return error ? (
      <>
        <p role="alert">{error}</p>
        <button type="button" onClick={refresh} disabled={busy}>Retry</button>
      </>
    ) : <p role="status">Loading Arrivals…</p>;
  }

  const { options, arrivals } = board;
  return (
    <>
      <header className={styles.toolbar}>
        <p>{airportName} · {options.timezone}</p>
        <button type="button" disabled={busy} onClick={refresh}>Refresh Arrivals</button>
      </header>
      <section className={styles.section}>
        <h2>Request landing</h2>
        <LandingRequestForm options={options} disabled={busy} record={record} />
      </section>

      <section className={styles.section}>
        <h2>Open Arrivals</h2>
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
        {arrivals.length === 0 && <p>No open Arrivals.</p>}
        <ul className={styles.arrivals}>
          {arrivals.map((arrival) => (
            <li key={arrival.id}>
              <ArrivalRow arrival={arrival} options={options} disabled={busy} record={record} />
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function LandingRequestForm({ options, disabled, record }: {
  options: ArrivalOptions; disabled: boolean; record: RecordStep;
}) {
  const [aircraftId, setAircraftId] = useState("");
  const [traffic, setTraffic] = useState("passenger");
  const [error, setError] = useState<string>();
  const aircraft = options.aircraft.find((item) => item.id === aircraftId);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const measure = String(data.get("measure") ?? "");
    const input = requestLandingSchema.safeParse({
      flightNumber: data.get("flight-number"),
      aircraftId,
      operatorId: aircraft?.operator.id,
      route: data.get("route"),
      traffic,
      [traffic === "passenger" ? "passengers" : "cargoKg"]: measure ? Number(measure) : undefined,
    });
    if (!input.success) {
      setError(issueMessages(input.error.issues));
      return;
    }
    setError(undefined);
    if (await record("request-landing", input.data)) {
      form.reset();
      setAircraftId("");
      setTraffic("passenger");
    }
  }

  if (!options.aircraft.length) return <p>An Airport Admin needs to register active aircraft and an Operator.</p>;

  return (
    <form onSubmit={submit}>
      <fieldset className={styles.fields} disabled={disabled}>
        <legend>Landing request details</legend>
        <label>Flight number <input name="flight-number" maxLength={24} required /></label>
        <label>Aircraft
          <select value={aircraftId} onChange={(event) => setAircraftId(event.target.value)} required>
            <option value="">Choose aircraft</option>
            {options.aircraft.map((item) => (
              <option key={item.id} value={item.id}>{item.registration} · {item.operator.name}</option>
            ))}
          </select>
        </label>
        <label>Route
          <select name="route">
            <option value="domestic">Domestic</option>
            <option value="international">International</option>
          </select>
        </label>
        <label>Traffic
          <select value={traffic} onChange={(event) => setTraffic(event.target.value)}>
            <option value="passenger">Passenger</option>
            <option value="cargo">Cargo</option>
          </select>
        </label>
        <label>
          {traffic === "passenger" ? "Passengers" : "Cargo (kg)"}
          <input key={traffic} name="measure" type="number" min="0" step={traffic === "passenger" ? "1" : "any"} required />
        </label>
        <button type="submit">Request landing</button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

function ArrivalRow({ arrival, options, disabled, record }: {
  arrival: Arrival; options: ArrivalOptions; disabled: boolean; record: RecordStep;
}) {
  const { state, occurredAt, runway } = arrival.latestEntry;
  const command = (action: string, body?: object) => record(`${arrival.id}/${action}`, body);

  function clear(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = clearToLandSchema.safeParse({ runwayId: new FormData(event.currentTarget).get("runway") });
    if (input.success) void command("clear-to-land", input.data);
  }

  function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = assignStandSchema.safeParse({ standId: new FormData(event.currentTarget).get("stand") });
    if (input.success) void command("assign-stand", input.data);
  }

  return (
    <article className={styles.card}>
      <header className={styles.toolbar}>
        <h3>{arrival.flightNumber}</h3>
        <strong>{ARRIVAL_STATE_LABELS[state]}</strong>
      </header>
      <p>
        {arrival.aircraft.registration} · {arrival.operator.name} · {arrival.route} ·{" "}
        {arrival.passengers === null ? `${arrival.cargoKg} kg cargo` : `${arrival.passengers} passengers`}
      </p>
      <p>
        <time dateTime={occurredAt}>{new Intl.DateTimeFormat("en-GB", {
          dateStyle: "medium", timeStyle: "short", timeZone: options.timezone,
        }).format(new Date(occurredAt))}</time>
        {runway && ` · Runway ${runway.designator}`}
      </p>
      {state === "landing_requested" && (
        <form onSubmit={clear} className={styles.controls}>
          <label>Runway
            <select name="runway" defaultValue="" required disabled={disabled}>
              <option value="">Choose runway</option>
              {options.runways.map((item) => (
                <option key={item.id} value={item.id} disabled={Boolean(item.unavailableReason)}>
                  {item.designator}{item.unavailableReason && ` — ${item.unavailableReason}`}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={disabled || !options.runways.some((item) => !item.unavailableReason)}>Clear to land</button>
        </form>
      )}
      {state === "cleared_to_land" && (
        <button type="button" disabled={disabled} onClick={() => void command("record-landing")}>Record landing</button>
      )}
      {state === "landed" && (
        <form onSubmit={assign} className={styles.controls}>
          <label>Stand
            <select name="stand" defaultValue="" required disabled={disabled}>
              <option value="">Choose stand</option>
              {options.stands.map((stand) => <option key={stand.id} value={stand.id}>{stand.designator}</option>)}
            </select>
          </label>
          <button type="submit" disabled={disabled || !options.stands.length}>Assign stand</button>
        </form>
      )}
    </article>
  );
}
