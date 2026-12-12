import type { FormEvent } from "react";
import { Button, type Column, StatusBadge } from "@runwayledger/ui";
import {
  type Departure, DELAY_REASON_LABELS, clearForTakeoffSchema, waitAtStandSchema,
} from "@runwayledger/contracts";
import { ClearanceControls, type MovementControls } from "./clearance-controls";
import styles from "../screen.module.css";

export function departureColumns(timezone: string, elapsedMinutes: number, waiting: boolean): Column<Departure>[] {
  return [
    { key: "flight", header: "Flight and aircraft", rowHeader: true, cell: (movement) => (
      <span className={styles.cellStack}>
        <span>{movement.flightNumber}</span>
        <span>{movement.aircraft.registration}</span>
        {movement.emergency ? <strong className={waiting ? styles.movementFlag : undefined}>Emergency</strong> : movement.priority && <strong>Priority</strong>}
      </span>
    ) },
    { key: "state", header: "State", cell: (movement) => <StatusBadge kind="departure" state={movement.latestEntry.state} /> },
    { key: "time", header: waiting ? "Requested" : "Since", emphasis: true, cell: (movement) => (
      <MovementTime value={waiting ? movement.requestedAt : movement.latestEntry.occurredAt} timezone={timezone} />
    ) },
    { key: "waiting", header: "Waiting", cell: (movement) => movement.latestEntry.delayReason && (
      <span className={styles.cellStack}>
        <span>{(movement.waitingMinutes + elapsedMinutes).toFixed(1)} min waiting</span>
        <span>{DELAY_REASON_LABELS[movement.latestEntry.delayReason]}</span>
      </span>
    ) },
    { key: "stand", header: "Stand", cell: (movement) => movement.latestEntry.stand?.designator },
    { key: "runway", header: "Runway", cell: (movement) => movement.latestEntry.runway?.designator },
    { key: "operator", header: "Operator", cell: (movement) => (
      <span className={styles.cellStack}>
        <span>{movement.operator.name}</span>
        {!movement.arrivalId && <span>No recorded Arrival</span>}
      </span>
    ) },
  ];
}

export function MovementTime({ value, timezone }: { value: string; timezone: string }) {
  return (
    <time dateTime={value}>
      {new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: timezone }).format(new Date(value))}
    </time>
  );
}

export function DepartureActions({ movement, controls }: { movement: Departure; controls: MovementControls }) {
  const { state, delayReason } = movement.latestEntry;
  const waiting = state === "takeoff_requested" || state === "waiting_at_stand";
  const command = (action: string, body?: object) => controls.record(`${movement.id}/${action}`, body);

  function wait(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = waitAtStandSchema.safeParse({ delayReason: new FormData(event.currentTarget).get("reason") });
    if (input.success) void command("wait-at-stand", input.data);
  }

  function clear(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = clearForTakeoffSchema.safeParse({ runwayId: new FormData(event.currentTarget).get("runway") });
    if (input.success) void command("clear-for-takeoff", input.data);
  }

  return (
    <div className={styles.stack}>
      {waiting && (
        <ClearanceControls
          runways={controls.options.runways}
          disabled={controls.disabled}
          delayReason={delayReason}
          clearLabel="Clear for take-off"
          waitLabel={state === "waiting_at_stand" ? "Update waiting reason" : "Wait at stand"}
          clear={clear}
          hold={wait}
        />
      )}
      {state === "cleared_for_takeoff" && (
        <Button size="small" type="button" disabled={controls.disabled} onClick={() => void command("record-departure")}>
          Record departure
        </Button>
      )}
    </div>
  );
}
