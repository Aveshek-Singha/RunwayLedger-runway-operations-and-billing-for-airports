import type { FormEvent } from "react";
import { type ArrivalOptions, type HoldArrivalInput, DELAY_REASON_LABELS } from "@runwayledger/contracts";
import styles from "./arrivals.module.css";

export type RecordStep = (action: string, body?: object) => Promise<boolean>;
export type MovementControls = { options: ArrivalOptions; disabled: boolean; record: RecordStep };

export function ClearanceControls({ runways, disabled, delayReason, clearLabel, waitLabel, clear, hold }: {
  runways: ArrivalOptions["runways"];
  disabled: boolean;
  delayReason: HoldArrivalInput["delayReason"] | null;
  clearLabel: string;
  waitLabel: string;
  clear: (event: FormEvent<HTMLFormElement>) => void;
  hold: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const unavailable = runways.every((runway) => Boolean(runway.unavailableReason));
  return (
    <>
      <form onSubmit={clear} className={styles.controls}>
        <label>Runway
          <select name="runway" defaultValue="" required disabled={disabled}>
            <option value="">Choose runway</option>
            {runways.map((item) => (
              <option key={item.id} value={item.id} disabled={Boolean(item.unavailableReason)}>
                {item.designator}{item.unavailableReason && ` — ${item.unavailableReason}`}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={disabled || unavailable}>{clearLabel}</button>
      </form>
      {unavailable && (
        <>
          <p className={styles.availability}>
            {runways.length
              ? runways.map((item) => `Runway ${item.designator} — ${item.unavailableReason}`).join(" · ")
              : "No active runways are configured."}
          </p>
          <form onSubmit={hold} className={styles.controls}>
            <label>Delay reason
              <select key={delayReason} name="reason" defaultValue={delayReason ?? ""} disabled={disabled} required>
                <option value="">Choose a delay reason</option>
                {Object.entries(DELAY_REASON_LABELS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
              </select>
            </label>
            <button type="submit" disabled={disabled}>{waitLabel}</button>
          </form>
        </>
      )}
    </>
  );
}
