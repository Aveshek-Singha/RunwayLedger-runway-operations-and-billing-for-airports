"use client";

import { Button, Checkbox, type Column, DataTable, EmptyState, ErrorState, LoadingState, NumberField, SelectField, StatusBadge, TextField, useToast } from "@runwayledger/ui";
import { Screen, Section } from "../screen";
import styles from "../screen.module.css";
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
import { DepartureActions, departureColumns, MovementTime } from "./departure-row";

export default function ArrivalsPage() {
  const session = authClient.useSession();
  const airport = authClient.useActiveOrganization();
  const role = authClient.useActiveMemberRole();

  return (
    <Screen title="Live clearance board">
      {session.isPending || airport.isPending || role.isPending ? (
        <LoadingState label="Loading Airport access…" />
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
    </Screen>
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
  const toast = useToast();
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
    try {
      const response = await api<Arrival | Departure>(`${path}/${direction}/${action}`, { method: "POST", body });
      if (!response.ok) {
        toast.show({ tone: "error", title: response.message });
        return false;
      }
      const movement = response.data;
      const label = "arrivalId" in movement
        ? DEPARTURE_STATE_LABELS[movement.latestEntry.state]
        : ARRIVAL_STATE_LABELS[movement.latestEntry.state];
      toast.show({ title: movement.flightNumber, description: label });
      await refresh();
      return true;
    } catch {
      toast.show({ tone: "error", title: "Could not confirm the step. Refresh the board before retrying." });
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!board) {
    return loadError
      ? <ErrorState title="Could not load the live board" message={loadError} onRetry={reload} />
      : <LoadingState label="Loading the live board…" />;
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
      <div className={styles.toolbar}>
        <div className={styles.meta}>
          <span>{airportName}</span>
          <span>{timezone}</span>
          <span role="status">{connection}</span>
        </div>
        <Button type="button" disabled={busy} onClick={reload}>Refresh board</Button>
      </div>
      {loadError && <ErrorState title="Could not refresh the live board" message={loadError} onRetry={reload} />}
      {operations && (
        <Section title="Request landing">
          <MovementRequestForm options={operations.options} disabled={busy} record={record("arrivals")} />
        </Section>
      )}
      <Section title="Landing clearance queue">
        <DataTable
          variant="board"
          className={styles.clearanceBoard}
          caption="Landing clearance queue"
          columns={arrivalColumns(timezone, elapsedMinutes, true)}
          rowKey={(arrival) => arrival.id}
          state={{ status: "ready", rows: live.landing }}
          rowActions={controls ? (arrival) => <ArrivalActions arrival={arrival} controls={controls} /> : undefined}
          empty={{ title: "No aircraft awaiting landing clearance.", description: canRecord ? "Request landing to add an Arrival to the queue." : "The queue fills when ATC requests landing." }}
        />
      </Section>
      {operations && (
        <Section title="Request take-off">
          <MovementRequestForm
            options={operations.options}
            parkedArrivals={operations.departures.parkedArrivals}
            disabled={busy}
            record={record("departures")}
          />
        </Section>
      )}
      <Section title="Take-off clearance queue">
        <DataTable
          variant="board"
          className={styles.clearanceBoard}
          caption="Take-off clearance queue"
          columns={departureColumns(timezone, elapsedMinutes, true)}
          rowKey={(movement) => movement.id}
          state={{ status: "ready", rows: live.takeoff }}
          rowActions={departureControls ? (movement) => <DepartureActions movement={movement} controls={departureControls} /> : undefined}
          empty={{ title: "No aircraft awaiting take-off clearance.", description: canRecord ? "Request take-off to add a Departure to the queue." : "The queue fills when ATC requests take-off." }}
        />
      </Section>
      {departureControls && (
        <Section title="After take-off clearance">
          <DataTable
            caption="After take-off clearance"
            columns={departureColumns(timezone, 0, false)}
            rowKey={(movement) => movement.id}
            state={{ status: "ready", rows: clearedDepartures }}
            rowActions={(movement) => <DepartureActions movement={movement} controls={departureControls} />}
            empty={{ title: "No Departures cleared for take-off", description: "Clear an aircraft for take-off to see it here." }}
          />
        </Section>
      )}
      {controls && (
        <Section title="After landing clearance">
          <DataTable
            caption="After landing clearance"
            columns={arrivalColumns(timezone, 0, false)}
            rowKey={(arrival) => arrival.id}
            state={{ status: "ready", rows: inProgress }}
            rowActions={(arrival) => <ArrivalActions arrival={arrival} controls={controls} />}
            empty={{ title: "No Arrivals between clearance and a stand", description: "Clear an aircraft to land to see it here." }}
          />
        </Section>
      )}
    </>
  );
}

function arrivalColumns(timezone: string, elapsedMinutes: number, waiting: boolean): Column<Arrival>[] {
  return [
    { key: "flight", header: "Flight and aircraft", rowHeader: true, cell: (arrival) => (
      <span className={styles.cellStack}>
        <span>{arrival.flightNumber}</span>
        <span>{arrival.aircraft.registration}</span>
        {arrival.emergency ? <strong className={waiting ? styles.movementFlag : undefined}>Emergency</strong> : arrival.priority && <strong>Priority</strong>}
      </span>
    ) },
    { key: "state", header: "State", cell: (arrival) => <StatusBadge kind="arrival" state={arrival.latestEntry.state} /> },
    { key: "time", header: waiting ? "Requested" : "Since", emphasis: true, cell: (arrival) => (
      <MovementTime value={waiting ? arrival.requestedAt : arrival.latestEntry.occurredAt} timezone={timezone} />
    ) },
    { key: "runway", header: "Runway", cell: (arrival) => arrival.latestEntry.runway?.designator },
    { key: "holding", header: "Holding", cell: (arrival) => arrival.latestEntry.delayReason && (
      <span className={styles.cellStack}>
        <span>{(arrival.holdingMinutes + elapsedMinutes).toFixed(1)} min in holding</span>
        <span>{DELAY_REASON_LABELS[arrival.latestEntry.delayReason]}</span>
      </span>
    ) },
    { key: "operator", header: "Operator", cell: (arrival) => arrival.operator.name },
    { key: "load", header: "Load", cell: (arrival) => (
      <span className={styles.cellStack}>
        <span>{arrival.route}</span>
        <span>{arrival.passengers === null ? `${arrival.cargoKg} kg cargo` : `${arrival.passengers} passengers`}</span>
      </span>
    ) },
  ];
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

  if (!options.aircraft.length) {
    return <EmptyState title="No active aircraft" description="An Airport Admin needs to register active aircraft and an Operator." />;
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <fieldset className={styles.fields} disabled={disabled}>
        <legend>{takeoff ? "Take-off request details" : "Landing request details"}</legend>
        {takeoff && (
          <SelectField
            label="Parked Arrival"
            value={arrivalId}
            onChange={(event) => setArrivalId(event.target.value)}
            options={[
              { value: "", label: "No recorded Arrival" },
              ...parkedArrivals.map((item) => ({
                value: item.id,
                label: `${item.flightNumber}, ${item.aircraft.registration}, Stand ${item.stand.designator}`,
              })),
            ]}
          />
        )}
        {takeoff && !arrivalId && (
          <SelectField
            label="Stand"
            name="stand"
            defaultValue=""
            required
            placeholder="Choose a free stand"
            options={options.stands.map((stand) => ({ value: stand.id, label: stand.designator }))}
          />
        )}
        <TextField label="Flight number" name="flight-number" maxLength={24} required />
        <SelectField
          label="Aircraft"
          value={parked?.aircraft.id ?? aircraftId}
          onChange={(event) => setAircraftId(event.target.value)}
          disabled={Boolean(parked)}
          required
          placeholder="Choose aircraft"
          options={options.aircraft.map((item) => ({ value: item.id, label: `${item.registration}, ${item.operator.name}` }))}
        />
        <SelectField label="Route" name="route" options={[{ value: "domestic", label: "Domestic" }, { value: "international", label: "International" }]} />
        <SelectField
          label="Traffic"
          value={traffic}
          onChange={(event) => setTraffic(event.target.value)}
          options={[{ value: "passenger", label: "Passenger" }, { value: "cargo", label: "Cargo" }]}
        />
        <NumberField label={traffic === "passenger" ? "Passengers" : "Cargo (kg)"}
          key={traffic} name="measure" type="number" min="0" step={traffic === "passenger" ? "1" : "any"} required />
        <div className={styles.actions}>
          <Checkbox label="Priority" name="priority" />
          <Checkbox label="Emergency" name="emergency" />
        </div>
      </fieldset>
      <div><Button type="submit" variant={takeoff ? "secondary" : "primary"} disabled={disabled || (takeoff && (arrivalId ? !parked : !options.stands.length))}>{requestLabel}</Button></div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

function ArrivalActions({ arrival, controls }: { arrival: Arrival; controls: MovementControls }) {
  const { state, delayReason } = arrival.latestEntry;
  const waiting = state === "landing_requested" || state === "holding";
  const command = (action: string, body?: object) => controls.record(`${arrival.id}/${action}`, body);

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
    <div className={styles.stack}>
      {waiting && (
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
      {state === "cleared_to_land" && (
        <Button size="small" type="button" disabled={controls.disabled} onClick={() => void command("record-landing")}>Record landing</Button>
      )}
      {state === "landed" && (
        <form onSubmit={assign} className={styles.stack}>
          <SelectField
            label="Stand"
            name="stand"
            defaultValue=""
            required
            disabled={controls.disabled}
            placeholder="Choose stand"
            options={controls.options.stands.map((stand) => ({ value: stand.id, label: stand.designator }))}
          />
          <Button size="small" type="submit" disabled={controls.disabled || !controls.options.stands.length}>Assign stand</Button>
        </form>
      )}
    </div>
  );
}
