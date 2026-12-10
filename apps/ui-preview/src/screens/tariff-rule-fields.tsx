"use client";

import { useState } from "react";
import type { TariffRuleInput } from "@runwayledger/contracts";
import { Button, MoneyField, NumberField, SelectField, TextField } from "@runwayledger/ui";
import styles from "./screens.module.css";

/** The web app's own basis labels (apps/web tariff-editor.tsx). */
export const BASIS_LABELS: Record<TariffRuleInput["basis"], string> = {
  flat: "Flat charge",
  perPassenger: "Per passenger",
  perCargoKg: "Per kg of cargo",
  per1000KgMtow: "Per 1,000 kg MTOW",
  perParkingNight: "Per parking night",
  perHour: "Per hour",
  perMinute: "Per minute",
  percentage: "Percentage of subtotal",
};

const CHOICES = [
  { name: "direction", label: "Direction", options: [["arrival", "Arrival"], ["departure", "Departure"]] },
  { name: "route", label: "Route", options: [["domestic", "Domestic"], ["international", "International"]] },
  { name: "traffic", label: "Traffic", options: [["passenger", "Passenger"], ["cargo", "Cargo"]] },
] as const;
const FLAGS = [
  { name: "priority", label: "Priority" },
  { name: "emergency", label: "Emergency" },
  { name: "overnight", label: "Overnight" },
] as const;

type Props = { id: number; number: number; initial?: TariffRuleInput; errors: Record<string, string>; onRemove?: () => void };

/** One Tariff rule, with the fields its basis needs. Rates are typed in taka and handed on in paisa. */
export function RuleFields({ id, number, initial, errors, onRemove }: Props) {
  const name = (field: string) => `rule-${id}-${field}`;
  const [basis, setBasis] = useState<string>(initial?.basis ?? "flat");
  const [rateType, setRateType] = useState(initial && "slabs" in initial && initial.slabs ? "slabs" : "single");
  const [slabs, setSlabs] = useState([1]);
  const conditions = (initial?.conditions ?? {}) as Record<string, string | boolean | undefined>;

  return (
    <fieldset className={styles.stack}>
      <legend className={styles.strong}>Rule {number}</legend>
      <div className={styles.fields}>
        <TextField label="Charge type" name={name("charge")} defaultValue={initial?.chargeType} maxLength={120} required error={errors[name("charge")]} />
        <SelectField label="Basis" name={name("basis")} value={basis} onChange={(event) => setBasis(event.target.value)} options={Object.entries(BASIS_LABELS).map(([value, label]) => ({ value, label }))} />
        {(basis === "perHour" || basis === "perMinute") && (
          <SelectField label="Time" name={name("time")} defaultValue={initial && "time" in initial ? initial.time : "holding"} options={[{ value: "holding", label: "Holding" }, { value: "parking", label: "Parking" }]} />
        )}
        {basis === "percentage" ? (
          <>
            <SelectField label="Effect" name={name("effect")} defaultValue={initial?.basis === "percentage" ? initial.effect : "surcharge"} options={[{ value: "surcharge", label: "Surcharge" }, { value: "discount", label: "Discount" }]} />
            <NumberField label="Rate" unit="basis points" name={name("rate")} defaultValue={initial?.basis === "percentage" ? initial.rateBps : undefined} required error={errors[name("rate")]} hint="100 basis points is 1%." />
          </>
        ) : (
          <>
            <SelectField label="Rate type" name={name("rate-type")} value={rateType} onChange={(event) => setRateType(event.target.value)} options={[{ value: "single", label: "Single rate" }, { value: "slabs", label: "Slabs" }]} />
            {rateType === "single" && (
              <MoneyField label="Rate" currency="BDT" name={name("rate")} defaultValue={initial && "rateMinor" in initial ? initial.rateMinor : null} required error={errors[name("rate")]} />
            )}
          </>
        )}
      </div>
      {basis !== "percentage" && rateType === "slabs" && (
        <fieldset className={styles.stack}>
          <legend>Slabs</legend>
          <div className={styles.fields}>
            {slabs.map((slab, index) => (
              <div key={slab} className={styles.stack}>
                <NumberField label={`Slab ${index + 1} up to`} unit="cumulative units" name={name(`slab-${slab}-limit`)} required />
                <MoneyField label={`Slab ${index + 1} rate`} currency="BDT" name={name(`slab-${slab}-rate`)} required />
                {slabs.length > 1 && (
                  <Button size="small" variant="quiet" onClick={() => setSlabs((list) => list.filter((item) => item !== slab))}>
                    Remove slab {index + 1}
                  </Button>
                )}
              </div>
            ))}
            <MoneyField label="Rate above the last limit" currency="BDT" name={name("slab-open-rate")} required />
          </div>
          <div className={styles.formActions}>
            <Button size="small" onClick={() => setSlabs((list) => [...list, Math.max(...list) + 1])}>Add slab limit</Button>
          </div>
        </fieldset>
      )}
      <fieldset className={styles.stack}>
        <legend>Movement conditions</legend>
        <div className={styles.fields}>
          {CHOICES.map((choice) => (
            <SelectField
              key={choice.name}
              label={choice.label}
              name={name(choice.name)}
              defaultValue={String(conditions[choice.name] ?? "")}
              options={[{ value: "", label: "Any" }, ...choice.options.map(([value, label]) => ({ value, label }))]}
            />
          ))}
          {FLAGS.map((flag) => (
            <SelectField
              key={flag.name}
              label={flag.label}
              name={name(flag.name)}
              defaultValue={conditions[flag.name] === undefined ? "" : String(conditions[flag.name])}
              options={[{ value: "", label: "Any" }, { value: "true", label: "Yes" }, { value: "false", label: "No" }]}
            />
          ))}
        </div>
      </fieldset>
      {onRemove && (
        <div className={styles.formActions}>
          <Button size="small" variant="quiet" onClick={onRemove}>Remove rule {number}</Button>
        </div>
      )}
    </fieldset>
  );
}
