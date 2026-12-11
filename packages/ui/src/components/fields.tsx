"use client";

import { type ChangeEvent, type InputHTMLAttributes, type ReactNode, type Ref, type SelectHTMLAttributes, useId, useState } from "react";
import { type Currency, minorToInput, parseMoneyInput } from "../format/money";
import { formatAirportTime, fromAirportWallTime, timeZoneOffsetLabel, toAirportWallTime } from "../format/time";
import { cx } from "./cx";
import styles from "./fields.module.css";

type FieldFrame = {
  /** The visible label; it is also the field's accessible name. */
  label: string;
  /** One line of help under the field. An error takes its place. */
  hint?: ReactNode;
  /** What is wrong and what to do, in one sentence. */
  error?: string;
};

function useFieldIds(id?: string) {
  const generated = useId();
  const fieldId = id ?? `field${generated}`;
  return { fieldId, helperId: `${fieldId}-helper` };
}

/** The message line under a field. Holds its height, so the form never jumps when an error appears. */
export function FieldError({ id, children }: { id?: string; children?: ReactNode }) {
  return (
    <p id={id} className={cx(styles.helper, styles.error)}>
      {children}
    </p>
  );
}

function Helper({ id, hint, error }: { id: string; hint?: ReactNode; error?: string }) {
  if (error) return <FieldError id={id}>{error}</FieldError>;
  return (
    <p id={hint ? id : undefined} className={styles.helper}>
      {hint}
    </p>
  );
}

function Label({ htmlFor, label, required }: { htmlFor: string; label: string; required?: boolean }) {
  return (
    <label htmlFor={htmlFor} className={styles.label}>
      {label}
      {required && <span className={styles.required}>Required</span>}
    </label>
  );
}

function describedBy(helperId: string, hint: ReactNode, error?: string) {
  return error || hint ? helperId : undefined;
}

export type TextFieldProps = FieldFrame & Omit<InputHTMLAttributes<HTMLInputElement>, "children"> & { ref?: Ref<HTMLInputElement> };

/** Text, email, password, search and date inputs. */
export function TextField({ label, hint, error, id, required, disabled, className, type = "text", ...input }: TextFieldProps) {
  const { fieldId, helperId } = useFieldIds(id);
  return (
    <div className={cx(styles.field, className)}>
      <Label htmlFor={fieldId} label={label} required={required} />
      <div className={styles.control} data-invalid={Boolean(error)} data-disabled={disabled}>
        <input
          {...input}
          id={fieldId}
          type={type}
          required={required}
          disabled={disabled}
          className={styles.input}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(helperId, hint, error)}
        />
      </div>
      <Helper id={helperId} hint={hint} error={error} />
    </div>
  );
}

export type NumberFieldProps = TextFieldProps & {
  /** Shown after the value and added to the name: `Cargo (kg)`. */
  unit?: string;
};

/** Counts and measures: passengers, cargo kg, MTOW, minutes. */
export function NumberField({ label, hint, error, id, required, disabled, className, unit, ...input }: NumberFieldProps) {
  const { fieldId, helperId } = useFieldIds(id);
  const name = unit ? `${label} (${unit})` : label;
  return (
    <div className={cx(styles.field, className)}>
      <Label htmlFor={fieldId} label={name} required={required} />
      <div className={styles.control} data-invalid={Boolean(error)} data-disabled={disabled}>
        <input
          inputMode="decimal"
          {...input}
          id={fieldId}
          type="number"
          required={required}
          disabled={disabled}
          className={styles.input}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(helperId, hint, error)}
        />
        {unit && <span className={styles.affix} aria-hidden="true">{unit}</span>}
      </div>
      <Helper id={helperId} hint={hint} error={error} />
    </div>
  );
}

export type MoneyFieldProps = FieldFrame & {
  id?: string;
  currency: Currency;
  /** Submitted as integer minor units (paisa, cents) under this name. */
  name?: string;
  /** The starting amount, in minor units. */
  defaultValue?: number | null;
  /** Every valid edit, in minor units; null while empty or invalid. */
  onValueChange?: (minor: number | null) => void;
  required?: boolean;
  disabled?: boolean;
  className?: string;
};

/** An amount in BDT or USD. People type major units; the form and the callback get minor units. */
export function MoneyField({ label, hint, error, id, currency, name, defaultValue, onValueChange, required, disabled, className }: MoneyFieldProps) {
  const { fieldId, helperId } = useFieldIds(id);
  const [text, setText] = useState(() => minorToInput(defaultValue));
  const [touched, setTouched] = useState(false);
  const parsed = parseMoneyInput(text);
  const ownError = touched && !parsed.ok ? parsed.message : undefined;
  const shownError = error ?? ownError;

  function change(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.value;
    setText(next);
    const result = parseMoneyInput(next);
    onValueChange?.(result.ok ? result.minor : null);
  }

  return (
    <div className={cx(styles.field, className)}>
      <Label htmlFor={fieldId} label={`${label} (${currency})`} required={required} />
      <div className={styles.control} data-invalid={Boolean(shownError)} data-disabled={disabled}>
        <span className={styles.affix} aria-hidden="true">{currency}</span>
        <input
          id={fieldId}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          value={text}
          required={required}
          disabled={disabled}
          className={cx(styles.input, styles.money)}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={describedBy(helperId, hint, shownError)}
          onChange={change}
          onBlur={() => setTouched(true)}
        />
      </div>
      {name && <input type="hidden" name={name} value={parsed.ok && parsed.minor !== null ? String(parsed.minor) : ""} />}
      <Helper id={helperId} hint={hint} error={shownError} />
    </div>
  );
}

export type DateTimeFieldProps = FieldFrame & {
  id?: string;
  name?: string;
  /** The Airport's IANA time zone, such as Asia/Dhaka. */
  timeZone: string;
  /** A UTC instant, or null when empty. */
  value: string | null;
  /** The UTC instant for the time entered at the Airport, or null when cleared. */
  onChange: (iso: string | null) => void;
  required?: boolean;
  disabled?: boolean;
  className?: string;
};

/** A date and time entered and shown in the Airport's time zone, stored as UTC. */
export function DateTimeField({ label, hint, error, id, name, timeZone, value, onChange, required, disabled, className }: DateTimeFieldProps) {
  const { fieldId, helperId } = useFieldIds(id);
  const [invalid, setInvalid] = useState<{ wall: string; timeZone: string }>();
  const invalidWall = !value && invalid?.timeZone === timeZone ? invalid.wall : undefined;
  const invalidMessage = invalidWall ? "This date and time does not exist in the Airport's time zone." : "";
  const shownError = error || invalidMessage;
  const zone = `${timeZone} time (${timeZoneOffsetLabel(timeZone, value ?? new Date())}).`;
  // The native picker orders day and month by the browser's locale, so a set value is echoed unambiguously.
  const reading = value ? `Reads as ${formatAirportTime(value, timeZone, "datetime")}, ${zone}` : zone;
  return (
    <div className={cx(styles.field, className)}>
      <Label htmlFor={fieldId} label={label} required={required} />
      <div className={styles.control} data-invalid={Boolean(shownError)} data-disabled={disabled}>
        <input
          id={fieldId}
          type="datetime-local"
          value={invalidWall ?? (value ? toAirportWallTime(value, timeZone) : "")}
          required={required}
          disabled={disabled}
          className={styles.input}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={helperId}
          ref={(input) => { input?.setCustomValidity(invalidMessage); }}
          onChange={(event) => {
            const wall = event.currentTarget.value;
            const instant = fromAirportWallTime(wall, timeZone);
            setInvalid(wall && !instant ? { wall, timeZone } : undefined);
            onChange(instant);
          }}
        />
      </div>
      {name && <input type="hidden" name={name} value={value ?? ""} />}
      <Helper id={helperId} error={shownError} hint={hint ?? <span className={styles.zone}>{reading}</span>} />
    </div>
  );
}

export type SelectOption = { value: string; label: string; disabled?: boolean };

export type SelectFieldProps = FieldFrame &
  Omit<SelectHTMLAttributes<HTMLSelectElement>, "children"> & {
    options: SelectOption[];
    /** A first, empty choice such as `Choose runway`. */
    placeholder?: string;
  };

/** A native select: keeps the platform's keyboard and screen-reader behaviour. */
export function SelectField({ label, hint, error, id, required, disabled, className, options, placeholder, ...select }: SelectFieldProps) {
  const { fieldId, helperId } = useFieldIds(id);
  const uncontrolledDefault = select.value === undefined && select.defaultValue === undefined && placeholder !== undefined ? "" : undefined;
  return (
    <div className={cx(styles.field, className)}>
      <Label htmlFor={fieldId} label={label} required={required} />
      <div className={styles.control} data-invalid={Boolean(error)} data-disabled={disabled}>
        <select
          defaultValue={uncontrolledDefault}
          {...select}
          id={fieldId}
          required={required}
          disabled={disabled}
          className={cx(styles.input, styles.select)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(helperId, hint, error)}
        >
          {placeholder !== undefined && <option value="" disabled={required}>{placeholder}</option>}
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
        <span className={styles.chevron} aria-hidden="true" />
      </div>
      <Helper id={helperId} hint={hint} error={error} />
    </div>
  );
}

export type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "children"> & {
  label: string;
  hint?: ReactNode;
  error?: string;
};

export function Checkbox({ label, hint, error, id, disabled, className, ...input }: CheckboxProps) {
  const { fieldId, helperId } = useFieldIds(id);
  return (
    <div className={cx(styles.field, className)}>
      <label htmlFor={fieldId} className={styles.choice} data-disabled={disabled}>
        <input
          {...input}
          id={fieldId}
          type="checkbox"
          disabled={disabled}
          className={styles.box}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(helperId, hint, error)}
        />
        {label}
      </label>
      {(hint || error) && <Helper id={helperId} hint={hint} error={error} />}
    </div>
  );
}

export type RadioGroupProps = {
  legend: string;
  name: string;
  options: SelectOption[];
  value: string | null;
  onChange: (value: string) => void;
  hint?: ReactNode;
  error?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
};

/** A choice between a few, shown all at once. Arrow keys move the choice, as the platform does. */
export function RadioGroup({ legend, name, options, value, onChange, hint, error, disabled, required, className }: RadioGroupProps) {
  const { helperId } = useFieldIds();
  return (
    <fieldset
      role="radiogroup"
      className={cx(styles.group, className)}
      disabled={disabled}
      aria-invalid={error ? true : undefined}
      aria-required={required || undefined}
      aria-describedby={describedBy(helperId, hint, error)}
    >
      <legend className={styles.label}>
        {legend}
        {required && <span className={styles.required}>Required</span>}
      </legend>
      <div className={styles.options}>
        {options.map((option) => (
          <label key={option.value} className={styles.choice} data-disabled={disabled || option.disabled}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              disabled={option.disabled}
              className={styles.box}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
      <Helper id={helperId} hint={hint} error={error} />
    </fieldset>
  );
}
