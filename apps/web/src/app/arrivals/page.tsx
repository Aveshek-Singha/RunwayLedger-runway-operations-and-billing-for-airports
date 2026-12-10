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
  type Departure,
  type DepartureOperations,
  type ParkedArrival,
  DEPARTURE_STATE_LABELS,
  holdArrivalSchema,
  type LiveBoard,
  type LiveBoardEvents,
  LIVE_BOARD_ROLES,
  MOVEMENTS_CHANGED,
  requestLandingSchema,
  requestTakeoffSchema,
} from "@runwayledger/contracts";
import { api, issueMessages } from "@/lib/api";
import { apiUrl } from "@/lib/api-status";
import { authClient } from "@/lib/auth-client";
import { ClearanceControls, type MovementControls, type RecordStep } from "./clearance-controls";
import { DepartureRow } from "./departure-row";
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

type BoardData = {
  live: LiveBoard;
  timezone: string;
  receivedAt: number;
  operations?: { arrivals: Arrival[]; options: ArrivalOptions; departures: DepartureOperations };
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

  const [live, arrivals, options, departures] = await Promise.all([
    liveBoard, read<Arrival[]>(`${path}/arrivals`), read<ArrivalOptions>(`${path}/arrivals/options`),
    read<DepartureOperations>(`${path}/departures`),
  ]);
  return { live, timezone: options.timezone, receivedAt: Date.now(), operations: { arrivals, options, departures } };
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

  const hasWaiting = board?.live.landing.some(({ latestEntry }) => latestEntry.state === "holding")
    || board?.live.takeoff.some(({ latestEntry }) => latestEntry.state === "waiting_at_stand");
  useEffect(() => {
    if (!hasWaiting) return;
    const interval = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(interval);
  }, [hasWaiting]);

  function reload() {
    if (socketRef.current && !socketRef.current.active) socketRef.current.connect();
    void refresh();
  }

  const record = (direction: "arrivals" | "departures"): RecordStep => async (action, body) => {
    setBusy(true);
    setActionError(undefined);
    setNotice(undefined);
    try {
      const response = await api<Arrival | Departure>(`${path}/${direction}/${action}`, { method: "POST", body });
      if (!response.ok) {
        setActionError(response.message);
        return false;
      }
      const movement = response.data;
      const label = "arrivalId" in movement
        ? DEPARTURE_STATE_LABELS[movement.latestEntry.state]
        : ARRIVAL_STATE_LABELS[movement.latestEntry.state];
      setNotice(`${movement.flightNumber} · ${label}`);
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
  const controls = operations && { options: operations.options, disabled: busy, record: record("arrivals") };
  const departureControls = operations && {
    options: operations.options, disabled: busy, record: record("departures"),
  };
  const clearedDepartures = operations?.departures.movements.filter(
    ({ latestEntry }) => latestEntry.state === "cleared_for_takeoff",
  ) ?? [];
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
          <MovementRequestForm options={operations.options} disabled={busy} record={record("arrivals")} />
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
      {operations && (
        <section className={styles.section}>
          <h2>Request take-off</h2>
          <MovementRequestForm
            options={operations.options}
            parkedArrivals={operations.departures.parkedArrivals}
            disabled={busy}
            record={record("departures")}
          />
        </section>
      )}
      <section className={styles.section}>
        <h2>Take-off clearance queue</h2>
        {live.takeoff.length === 0 ? <p>No aircraft awaiting take-off clearance.</p> : (
          <ol className={styles.arrivals}>
            {live.takeoff.map((movement) => (
              <li key={movement.id}>
                <DepartureRow movement={movement} timezone={timezone} controls={departureControls} elapsedMinutes={elapsedMinutes} />
              </li>
            ))}
          </ol>
        )}
      </section>
      {clearedDepartures.length > 0 && (
        <section className={styles.section}>
          <h2>After take-off clearance</h2>
          <ul className={styles.arrivals}>
            {clearedDepartures.map((movement) => (
              <li key={movement.id}><DepartureRow movement={movement} timezone={timezone} controls={departureControls} /></li>
            ))}
          </ul>
        </section>
      )}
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

function MovementRequestForm({ options, parkedArrivals, disabled, record }: {
  options: ArrivalOptions; parkedArrivals?: ParkedArrival[]; disabled: boolean; record: RecordStep;
}) {
  const takeoff = parkedArrivals !== undefined;
  const [arrivalId, setArrivalId] = useState("");
  const parked = parkedArrivals?.find((arrival) => arrival.id === arrivalId);
  const requestLabel = takeoff ? "Request take-off" : "Request landing";
  const [aircraftId, setAircraftId] = useState("");
  const [traffic, setTraffic] = useState("passenger");
  const [error, setError] = useState<string>();
  const aircraft = parked ? { ...parked.aircraft, operator: parked.operator } : options.aircraft.find((item) => item.id === aircraftId);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const measure = String(data.get("measure") ?? "");
    const details = {
      flightNumber: data.get("flight-number"),
      aircraftId: aircraft?.id,
      operatorId: aircraft?.operator.id,
      route: data.get("route"),
      traffic,
      priority: data.has("priority"),
      emergency: data.has("emergency"),
      [traffic === "passenger" ? "passengers" : "cargoKg"]: measure ? Number(measure) : undefined,
    };
    const input = takeoff
      ? requestTakeoffSchema.safeParse({
          details, parking: arrivalId ? { arrivalId } : { standId: data.get("stand") },
        })
      : requestLandingSchema.safeParse(details);
    if (!input.success) {
      setError(issueMessages(input.error.issues));
      return;
    }
    setError(undefined);
    if (await record(takeoff ? "request-takeoff" : "request-landing", input.data)) {
      form.reset();
      setAircraftId("");
      setArrivalId("");
      setTraffic("passenger");
    }
  }

  if (!options.aircraft.length) return <p>An Airport Admin needs to register active aircraft and an Operator.</p>;

  return (
    <form onSubmit={submit}>
      <fieldset className={styles.fields} disabled={disabled}>
        <legend>{takeoff ? "Take-off request details" : "Landing request details"}</legend>
        {takeoff && (
          <label>Parked Arrival
            <select value={arrivalId} onChange={(event) => setArrivalId(event.target.value)}>
              <option value="">No recorded Arrival</option>
              {parkedArrivals.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.flightNumber} · {item.aircraft.registration} · Stand {item.stand.designator}
                </option>
              ))}
            </select>
          </label>
        )}
        {takeoff && !arrivalId && (
          <label>Stand
            <select name="stand" defaultValue="" required>
              <option value="">Choose a free stand</option>
              {options.stands.map((stand) => <option key={stand.id} value={stand.id}>{stand.designator}</option>)}
            </select>
          </label>
        )}
        <label>Flight number <input name="flight-number" maxLength={24} required /></label>
        <label>Aircraft
          <select value={parked?.aircraft.id ?? aircraftId} onChange={(event) => setAircraftId(event.target.value)} disabled={Boolean(parked)} required>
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
        <button type="submit" disabled={takeoff && (arrivalId ? !parked : !options.stands.length)}>{requestLabel}</button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

function ArrivalRow({ arrival, timezone, controls, elapsedMinutes = 0 }: {
  arrival: Arrival;
  timezone: string;
  controls?: MovementControls;
  elapsedMinutes?: number;
}) {
  const { state, occurredAt, runway, delayReason } = arrival.latestEntry;
  const waiting = state === "landing_requested" || state === "holding";
  const time = waiting ? arrival.requestedAt : occurredAt;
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
        <ClearanceControls
          runways={controls.options.runways}
          disabled={controls.disabled}
          delayReason={delayReason}
          clearLabel="Clear to land"
          waitLabel={state === "holding" ? "Update holding reason" : "Place in holding"}
          clear={clear}
          hold={hold}
        />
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
