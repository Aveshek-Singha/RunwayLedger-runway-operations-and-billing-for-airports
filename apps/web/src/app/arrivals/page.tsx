"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import {
  type Airport,
  type Arrival,
  type ArrivalOptions,
  ARRIVAL_STATE_LABELS,
  assignStandSchema,
  clearToLandSchema,
  DELAY_REASON_LABELS,
  holdArrivalSchema,
  type LiveBoard,
  type LiveBoardEvents,
  LIVE_BOARD_ROLES,
  MOVEMENTS_CHANGED,
  requestLandingSchema,
} from "@runwayledger/contracts";
import { api, issueMessages } from "@/lib/api";
import { apiUrl } from "@/lib/api-status";
import { authClient } from "@/lib/auth-client";
import styles from "./arrivals.module.css";

export default function ArrivalsPage() {
  const session = authClient.useSession();
  const airport = authClient.useActiveOrganization();
  const role = authClient.useActiveMemberRole();

  return (
    <main className={styles.page}>
      <Link href="/">Home</Link>
      <h1>Live clearance board</h1>
      {session.isPending || airport.isPending || role.isPending ? (
        <p>Loading Airport access…</p>
      ) : session.data && airport.data && LIVE_BOARD_ROLES.some((allowed) => allowed === role.data?.role) ? (
        <Board
          key={`${airport.data.id}:${session.data.user.id}:${role.data?.role}`}
          airportId={airport.data.id}
          airportName={airport.data.name}
          canRecord={role.data?.role === "atc"}
        />
      ) : (
        <p>ATC and Management can view the live board for the active Airport.</p>
      )}
    </main>
  );
}

type RecordStep = (action: string, body?: object) => Promise<boolean>;
type BoardData = {
  live: LiveBoard;
  timezone: string;
  receivedAt: number;
  operations?: { arrivals: Arrival[]; options: ArrivalOptions };
};

async function read<T>(path: string): Promise<T> {
  const response = await api<T>(path);
  if (!response.ok) throw new Error(response.message);
  return response.data;
}

async function readBoard(path: string, canRecord: boolean): Promise<BoardData> {
  const liveBoard = read<LiveBoard>(`${path}/live-board`);
  if (!canRecord) {
    const [live, airport] = await Promise.all([liveBoard, read<Airport>(path)]);
    return { live, timezone: airport.timezone, receivedAt: Date.now() };
  }

  const [live, arrivals, options] = await Promise.all([
    liveBoard, read<Arrival[]>(`${path}/arrivals`), read<ArrivalOptions>(`${path}/arrivals/options`),
  ]);
  return { live, timezone: options.timezone, receivedAt: Date.now(), operations: { arrivals, options } };
}

function Board({ airportId, airportName, canRecord }: { airportId: string; airportName: string; canRecord: boolean }) {
  const path = `/airports/${airportId}`;
  const [board, setBoard] = useState<BoardData>();
  const [busy, setBusy] = useState(false);
  const [connection, setConnection] = useState<"Connecting…" | "Live" | "Live updates paused">("Connecting…");
  const [loadError, setLoadError] = useState<string>();
  const [actionError, setActionError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [now, setNow] = useState(0);
  const requestVersion = useRef(0);
  const socketRef = useRef<Socket<LiveBoardEvents> | null>(null);

  const refresh = useCallback(async () => {
    const version = ++requestVersion.current;
    try {
      const data = await readBoard(path, canRecord);
      if (version !== requestVersion.current) return;
      setBoard(data);
      setLoadError(undefined);
    } catch (cause) {
      if (version === requestVersion.current) {
        setLoadError(cause instanceof Error ? cause.message : "Could not load the live board.");
      }
    }
  }, [path, canRecord]);

  useEffect(() => {
    const socket: Socket<LiveBoardEvents> = io(apiUrl("/"), { withCredentials: true, autoConnect: false });
    socketRef.current = socket;
    const paused = () => setConnection("Live updates paused");
    socket.on("connect", () => {
      setConnection("Live");
      void refresh();
    });
    socket.on("connect_error", paused);
    socket.on("disconnect", paused);
    socket.on(MOVEMENTS_CHANGED, () => void refresh());
    socket.connect();
    void refresh();

    return () => {
      requestVersion.current++;
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [refresh]);

  const hasHolding = board?.live.landing.some(({ latestEntry }) => latestEntry.state === "holding") ?? false;
  useEffect(() => {
    if (!hasHolding) return;
    const interval = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(interval);
  }, [hasHolding]);

  function reload() {
    if (socketRef.current && !socketRef.current.active) socketRef.current.connect();
    void refresh();
  }

  const record: RecordStep = async (action, body) => {
    setBusy(true);
    setActionError(undefined);
    setNotice(undefined);
    try {
      const response = await api<Arrival>(`${path}/arrivals/${action}`, { method: "POST", body });
      if (!response.ok) {
        setActionError(response.message);
        return false;
      }
      const { flightNumber, latestEntry } = response.data;
      setNotice(`${flightNumber} · ${ARRIVAL_STATE_LABELS[latestEntry.state]}`);
      await refresh();
      return true;
    } catch {
      setActionError("Could not confirm the step. Refresh the board before retrying.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!board) {
    return loadError ? (
      <>
        <p role="alert">{loadError}</p>
        <button type="button" onClick={reload}>Retry</button>
      </>
    ) : <p role="status">Loading the live board…</p>;
  }

  const { live, operations, timezone, receivedAt } = board;
  const waitingIds = new Set(live.landing.map((arrival) => arrival.id));
  const inProgress = operations?.arrivals.filter((arrival) => (
    arrival.latestEntry.state === "cleared_to_land" || arrival.latestEntry.state === "landed"
  ) && !waitingIds.has(arrival.id)) ?? [];
  const controls = operations && { options: operations.options, disabled: busy, record };
  const elapsedMinutes = Math.max(0, now - receivedAt) / 60_000;
  return (
    <>
      <header className={styles.toolbar}>
        <p>{airportName} · {timezone} · <span role="status">{connection}</span></p>
        <button type="button" disabled={busy} onClick={reload}>Refresh board</button>
      </header>
      {notice && <p role="status">{notice}</p>}
      {actionError && <p role="alert">{actionError}</p>}
      {loadError && <p role="alert">{loadError}</p>}
      {operations && (
        <section className={styles.section}>
          <h2>Request landing</h2>
          <LandingRequestForm options={operations.options} disabled={busy} record={record} />
        </section>
      )}
      <section className={styles.section}>
        <h2>Landing clearance queue</h2>
        {live.landing.length === 0 ? <p>No aircraft awaiting landing clearance.</p> : (
          <ol className={styles.arrivals}>
            {live.landing.map((arrival) => (
              <li key={arrival.id}>
                <ArrivalRow arrival={arrival} timezone={timezone} controls={controls} elapsedMinutes={elapsedMinutes} />
              </li>
            ))}
          </ol>
        )}
      </section>
      <section className={styles.section}>
        <h2>Take-off clearance queue</h2>
        {live.takeoff.length === 0 ? <p>No aircraft awaiting take-off clearance.</p> : (
          <ol className={styles.arrivals}>
            {live.takeoff.map((movement) => (
              <li key={movement.id} className={styles.card}>
                <strong>{movement.flightNumber}</strong> · {movement.aircraft.registration} · {movement.operator.name}
                {movement.emergency ? " · Emergency" : movement.priority ? " · Priority" : ""}
              </li>
            ))}
          </ol>
        )}
      </section>
      {operations && inProgress.length > 0 && (
        <section className={styles.section}>
          <h2>After landing clearance</h2>
          <ul className={styles.arrivals}>
            {inProgress.map((arrival) => (
              <li key={arrival.id}><ArrivalRow arrival={arrival} timezone={timezone} controls={controls} /></li>
            ))}
          </ul>
        </section>
      )}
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
      priority: data.has("priority"),
      emergency: data.has("emergency"),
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
        <div className={styles.flags}>
          <label><input type="checkbox" name="priority" /> Priority</label>
          <label><input type="checkbox" name="emergency" /> Emergency</label>
        </div>
        <button type="submit">Request landing</button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

function ArrivalRow({ arrival, timezone, controls, elapsedMinutes = 0 }: {
  arrival: Arrival;
  timezone: string;
  controls?: { options: ArrivalOptions; disabled: boolean; record: RecordStep };
  elapsedMinutes?: number;
}) {
  const { state, occurredAt, runway, delayReason } = arrival.latestEntry;
  const waiting = state === "landing_requested" || state === "holding";
  const time = waiting ? arrival.requestedAt : occurredAt;
  const unavailable = !controls?.options.runways.some((item) => item.unavailableReason === null);
  const command = (action: string, body?: object) => controls?.record(`${arrival.id}/${action}`, body);

  function hold(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = holdArrivalSchema.safeParse({ delayReason: new FormData(event.currentTarget).get("reason") });
    if (input.success) void command("hold", input.data);
  }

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
        <strong>
          {arrival.emergency ? "Emergency · " : arrival.priority ? "Priority · " : ""}{ARRIVAL_STATE_LABELS[state]}
        </strong>
      </header>
      <p>
        {arrival.aircraft.registration} · {arrival.operator.name} · {arrival.route} ·{" "}
        {arrival.passengers === null ? `${arrival.cargoKg} kg cargo` : `${arrival.passengers} passengers`}
      </p>
      <p>
        {waiting && "Requested "}
        <time dateTime={time}>{new Intl.DateTimeFormat("en-GB", {
          dateStyle: "medium", timeStyle: "short", timeZone: timezone,
        }).format(new Date(time))}</time>
        {runway && ` · Runway ${runway.designator}`}
      </p>
      {delayReason && (
        <p>{DELAY_REASON_LABELS[delayReason]} · {(arrival.holdingMinutes + elapsedMinutes).toFixed(1)} min in holding</p>
      )}
      {controls && waiting && (
        <>
          <form onSubmit={clear} className={styles.controls}>
            <label>Runway
              <select name="runway" defaultValue="" required disabled={controls.disabled}>
                <option value="">Choose runway</option>
                {controls.options.runways.map((item) => (
                  <option key={item.id} value={item.id} disabled={Boolean(item.unavailableReason)}>
                    {item.designator}{item.unavailableReason && ` — ${item.unavailableReason}`}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" disabled={controls.disabled || unavailable}>Clear to land</button>
          </form>
          {unavailable && (
            <>
              <p className={styles.availability}>
                {controls.options.runways.length
                  ? controls.options.runways.map((item) => `Runway ${item.designator} — ${item.unavailableReason}`).join(" · ")
                  : "No active runways are configured."}
              </p>
              <form onSubmit={hold} className={styles.controls}>
                <label>Delay reason
                  <select key={delayReason} name="reason" defaultValue={delayReason ?? ""} disabled={controls.disabled} required>
                    <option value="">Choose a delay reason</option>
                    {Object.entries(DELAY_REASON_LABELS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
                  </select>
                </label>
                <button type="submit" disabled={controls.disabled}>{state === "holding" ? "Update holding reason" : "Place in holding"}</button>
              </form>
            </>
          )}
        </>
      )}
      {controls && state === "cleared_to_land" && (
        <button type="button" disabled={controls.disabled} onClick={() => void command("record-landing")}>Record landing</button>
      )}
      {controls && state === "landed" && (
        <form onSubmit={assign} className={styles.controls}>
          <label>Stand
            <select name="stand" defaultValue="" required disabled={controls.disabled}>
              <option value="">Choose stand</option>
              {controls.options.stands.map((stand) => <option key={stand.id} value={stand.id}>{stand.designator}</option>)}
            </select>
          </label>
          <button type="submit" disabled={controls.disabled || !controls.options.stands.length}>Assign stand</button>
        </form>
      )}
    </article>
  );
}
