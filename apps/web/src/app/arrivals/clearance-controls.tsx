import type { FormEvent } from "react";
import { Button, SelectField } from "@runwayledger/ui";
import { type ArrivalOptions, type HoldArrivalInput, DELAY_REASON_LABELS } from "@runwayledger/contracts";
import styles from "../screen.module.css";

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
      <form onSubmit={clear} className={styles.clearanceForm}>
        <SelectField
          label="Runway"
          name="runway"
          defaultValue=""
          required
          disabled={disabled}
          placeholder="Choose runway"
          options={runways.map((runway) => ({
            value: runway.id,
            label: runway.unavailableReason ? `${runway.designator}, ${runway.unavailableReason}` : runway.designator,
            disabled: Boolean(runway.unavailableReason),
          }))}
        />
        <Button size="small" type="submit" disabled={disabled || unavailable}>{clearLabel}</Button>
      </form>
      {unavailable && (
        <>
          {runways.length ? (
            <ul className={styles.stack}>
              {runways.map((item) => <li key={item.id}>Runway {item.designator}, {item.unavailableReason}</li>)}
            </ul>
          ) : <p>No active runways are configured.</p>}
          <form onSubmit={hold} className={styles.clearanceForm}>
            <SelectField
              label="Delay reason"
              key={delayReason}
              name="reason"
              defaultValue={delayReason ?? ""}
              disabled={disabled}
              required
              placeholder="Choose a delay reason"
              options={Object.entries(DELAY_REASON_LABELS).map(([value, label]) => ({ value, label }))}
            />
            <Button size="small" type="submit" disabled={disabled}>{waitLabel}</Button>
          </form>
        </>
      )}
    </>
  );
}
