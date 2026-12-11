"use client";

import { type ReactNode, useState } from "react";
import { ConfirmDialog, SelectField, type SelectOption } from "@runwayledger/ui";
import { DELAY_REASON_LABELS } from "@runwayledger/contracts";
import { arrivalOptions, freeStands } from "@/mocks/arrivals";
import { useNotSent } from "./preview-state";

export type Step = {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  /** A choice the step needs, such as the runway or the delay reason. */
  choice?: { label: string; placeholder: string; options: SelectOption[]; missing: string };
  tone?: "primary" | "danger";
};

export const RUNWAY_CHOICE: Step["choice"] = {
  label: "Runway",
  placeholder: "Choose runway",
  missing: "Choose an open runway.",
  options: arrivalOptions.runways.map((runway) => ({
    value: runway.id,
    label: runway.unavailableReason ? `${runway.designator}, ${runway.unavailableReason.toLowerCase()}` : runway.designator,
    disabled: Boolean(runway.unavailableReason),
  })),
};

export const DELAY_CHOICE: Step["choice"] = {
  label: "Delay reason",
  placeholder: "Choose a delay reason",
  missing: "Choose the reason for the delay.",
  options: Object.entries(DELAY_REASON_LABELS).map(([value, label]) => ({ value, label })),
};

export const STAND_CHOICE: Step["choice"] = {
  label: "Stand",
  placeholder: "Choose stand",
  missing: "Choose a free stand.",
  options: freeStands.map((stand) => ({ value: stand.id, label: stand.designator })),
};

/** One step on a Movement, confirmed in a dialog. The preview stops at the request and says so. */
export function StepDialog({ step, onClose }: { step: Step | null; onClose: () => void }) {
  const notSent = useNotSent();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string>();

  function close() {
    setValue("");
    setError(undefined);
    onClose();
  }

  return (
    <ConfirmDialog
      open={step !== null}
      title={step?.title ?? ""}
      confirmLabel={step?.confirmLabel ?? "Confirm"}
      tone={step?.tone ?? "primary"}
      onCancel={close}
      onConfirm={() => {
        if (step?.choice && !step.choice.options.some((option) => option.value === value && !option.disabled)) {
          setError(step.choice.missing);
          return;
        }
        notSent(step?.confirmLabel ?? "Step");
        close();
      }}
    >
      {step?.body}
      {step?.choice && (
        <SelectField
          label={step.choice.label}
          placeholder={step.choice.placeholder}
          options={step.choice.options}
          value={value}
          error={error}
          required
          onChange={(event) => {
            setValue(event.target.value);
            setError(undefined);
          }}
        />
      )}
    </ConfirmDialog>
  );
}
