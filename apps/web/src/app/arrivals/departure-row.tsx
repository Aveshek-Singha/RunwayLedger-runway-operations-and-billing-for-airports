import type { FormEvent } from "react";
import {
  type Departure, DEPARTURE_STATE_LABELS, DELAY_REASON_LABELS, clearForTakeoffSchema, waitAtStandSchema,
} from "@runwayledger/contracts";
import { ClearanceControls, type MovementControls } from "./clearance-controls";
import styles from "./arrivals.module.css";

export function DepartureRow({ movement, timezone, controls, elapsedMinutes = 0 }: {
  movement: Departure;
  timezone: string;
  controls?: MovementControls;
  elapsedMinutes?: number;
}) {
  const { state, stand, runway, delayReason } = movement.latestEntry;
  const waiting = state === "takeoff_requested" || state === "waiting_at_stand";
  const time = waiting ? movement.requestedAt : movement.latestEntry.occurredAt;
  const command = (action: string, body?: object) => controls?.record(`${movement.id}/${action}`, body);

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
    <article className={styles.card}>
      <header className={styles.toolbar}>
        <h3>{movement.flightNumber}</h3>
        <strong>
          {movement.emergency ? "Emergency · " : movement.priority ? "Priority · " : ""}{DEPARTURE_STATE_LABELS[state]}
        </strong>
      </header>
      <p>
        {movement.aircraft.registration} · {movement.operator.name}{stand && ` · Stand ${stand.designator}`}
        {!movement.arrivalId && " · No recorded Arrival"}
      </p>
      <p>
        {waiting && "Requested "}
        <time dateTime={time}>{new Intl.DateTimeFormat("en-GB", {
          dateStyle: "medium", timeStyle: "short", timeZone: timezone,
        }).format(new Date(time))}</time>
        {runway && ` · Runway ${runway.designator}`}
      </p>
      {delayReason && <p>{DELAY_REASON_LABELS[delayReason]} · {(movement.waitingMinutes + elapsedMinutes).toFixed(1)} min waiting</p>}
      {controls && waiting && (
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
      {controls && state === "cleared_for_takeoff" && (
        <button type="button" disabled={controls.disabled} onClick={() => void command("record-departure")}>
          Record departure
        </button>
      )}
    </article>
  );
}
