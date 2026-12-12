"use client";

import { type FormEvent, useRef, useState } from "react";
import { Button, NumberField, SelectField, TextField } from "@runwayledger/ui";
import {
  type AirportMember,
  changeTariffVersionSchema,
  createTariffVersionSchema,
  type TariffRuleInput,
  type TariffVersion,
  TARIFF_UNIT_BASES,
} from "@runwayledger/contracts";
import { issueMessages } from "@/lib/api";
import styles from "../screen.module.css";

const bases = [...TARIFF_UNIT_BASES, "perHour", "perMinute", "percentage"] as const;
type Basis = (typeof bases)[number];
const basisLabels: Record<Basis, string> = {
  flat: "Flat charge",
  perPassenger: "Per passenger",
  perCargoKg: "Per kg of cargo",
  per1000KgMtow: "Per 1,000 kg MTOW",
  perParkingNight: "Per parking night",
  perHour: "Per hour",
  perMinute: "Per minute",
  percentage: "Percentage of subtotal",
};

const choices = [
  { name: "direction", label: "Direction", options: ["arrival", "departure"] },
  { name: "route", label: "Route", options: ["domestic", "international"] },
  { name: "traffic", label: "Traffic", options: ["passenger", "cargo"] },
] as const;
const flags = [
  { name: "priority", label: "Priority" },
  { name: "emergency", label: "Emergency" },
  { name: "overnight", label: "Overnight" },
] as const;

const count = (value: FormDataEntryValue | null) => value ? Number(value) : undefined;

function readRule(data: FormData, id: number) {
  const read = (name: string) => data.get(`rule-${id}-${name}`);
  const basis = read("basis");
  const conditions = Object.fromEntries([
    ...choices.map(({ name }) => [name, read(name)]),
    ...flags.map(({ name }) => [name, read(name) === "" ? null : read(name) === "true"]),
  ].filter(([, value]) => value !== null && value !== ""));
  const details = {
    chargeType: read("charge"),
    basis,
    ...(Object.keys(conditions).length && { conditions }),
  };
  if (basis === "percentage") {
    return { ...details, effect: read("effect"), rateBps: count(read("basis-points")) };
  }
  const timeBasis = basis === "perHour" || basis === "perMinute" ? { time: read("time") } : {};
  if (read("rate-type") === "slabs") {
    const bounds = data.getAll(`rule-${id}-bound`);
    const rates = data.getAll(`rule-${id}-slab-rate`);
    const slabs = rates.map((rate, index) => ({
      upTo: index === rates.length - 1 ? null : count(bounds[index] ?? null),
      rateMinor: count(rate),
    }));
    return { ...details, ...timeBasis, slabs };
  }
  return { ...details, ...timeBasis, rateMinor: count(read("rate")) };
}

type RuleRow = { id: number; initial?: TariffRuleInput };

export function TariffEditor({
  members, actorId, version, latestDate, save, cancel,
}: {
  members: AirportMember[];
  actorId: string;
  version?: TariffVersion;
  latestDate?: string;
  save: (body: object, versionId?: string) => Promise<void>;
  cancel: () => void;
}) {
  const [rules, setRules] = useState<RuleRow[]>(() =>
    version ? version.rules.map((initial, id) => ({ id, initial })) : [{ id: 0 }],
  );
  const nextId = useRef(rules.length);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const approvedById = version?.approvedById ?? actorId;
  const priorApproverLeft = version && !members.some((member) => member.userId === approvedById);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const input = { approvedById: data.get("approver"), rules: rules.map(({ id }) => readRule(data, id)) };
    const parsed = version
      ? changeTariffVersionSchema.safeParse(input)
      : createTariffVersionSchema.safeParse({ ...input, effectiveFrom: data.get("effective-from") });
    if (!parsed.success) {
      setError(issueMessages(parsed.error.issues.map((issue) => ({
        message: issue.path[0] === "rules" && typeof issue.path[1] === "number"
          ? `Rule ${issue.path[1] + 1}: ${issue.message}`
          : issue.message,
      }))));
      return;
    }
    setSaving(true);
    setError(undefined);
    try {
      await save(parsed.data, version?.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the Tariff version.");
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className={styles.form}>
      <fieldset className={styles.fieldset} disabled={saving}>
        <legend>{version ? `Edit version from ${version.effectiveFrom}` : "New Tariff version"}</legend>
        <div className={styles.fields}>
          {!version && <TextField label="Effective from" type="date" name="effective-from" required />}
          <SelectField
            label="Approver"
            name="approver"
            defaultValue={priorApproverLeft ? "" : approvedById}
            required
            placeholder="Choose an Airport member"
            options={members.map((member) => ({ value: member.userId, label: member.name }))}
          />
        </div>
        {!version && latestDate && <p>Choose a date after {latestDate}. The previous version ends on the new date.</p>}
        {rules.map(({ id, initial }, index) => (
          <RuleFields key={id} id={id} number={index + 1} initial={initial}
            remove={rules.length > 1 ? () => setRules((rows) => rows.filter((row) => row.id !== id)) : undefined} />
        ))}
        <div className={styles.actions}>
          <Button type="button" onClick={() => {
            const id = nextId.current++;
            setRules((rows) => [...rows, { id }]);
          }}>Add rule</Button>
          <Button type="submit" variant="primary" busy={saving}>{saving ? "Saving…" : "Save version"}</Button>
          <Button type="button" onClick={cancel}>Cancel</Button>
        </div>
        {error && <p role="alert">{error}</p>}
      </fieldset>
    </form>
  );
}

function RuleFields({ id, number, initial, remove }: {
  id: number; number: number; initial?: TariffRuleInput; remove?: () => void;
}) {
  const [basis, setBasis] = useState<Basis>(initial?.basis ?? "flat");
  const initialSlabs = initial && "slabs" in initial ? initial.slabs : undefined;
  const [rateType, setRateType] = useState(initialSlabs ? "slabs" : "single");
  const name = (field: string) => `rule-${id}-${field}`;

  return (
    <fieldset className={styles.fieldset}>
      <legend>Rule {number}</legend>
      <div className={styles.fields}>
        <TextField label="Charge type" name={name("charge")} defaultValue={initial?.chargeType} maxLength={120} required />
        <SelectField
          label="Basis"
          name={name("basis")}
          value={basis}
          options={bases.map((value) => ({ value, label: basisLabels[value] }))}
          onChange={(event) => {
            const value = bases.find((option) => option === event.target.value);
            if (value) setBasis(value);
          }}
        />
        {(basis === "perHour" || basis === "perMinute") && (
          <SelectField
            label="Time"
            name={name("time")}
            defaultValue={initial && "time" in initial ? initial.time : "holding"}
            options={[{ value: "holding", label: "Holding" }, { value: "parking", label: "Parking" }]}
          />
        )}
        {basis === "percentage" ? (
          <>
            <SelectField
              label="Effect"
              name={name("effect")}
              defaultValue={initial?.basis === "percentage" ? initial.effect : "surcharge"}
              options={[{ value: "surcharge", label: "Surcharge" }, { value: "discount", label: "Discount" }]}
            />
            <Rate label="Rate (basis points)" name={name("basis-points")}
              initial={initial?.basis === "percentage" ? initial.rateBps : undefined} />
          </>
        ) : (
          <>
            <SelectField
              label="Rate type"
              name={name("rate-type")}
              value={rateType}
              onChange={(event) => setRateType(event.target.value)}
              options={[{ value: "single", label: "Single rate" }, { value: "slabs", label: "Slabs" }]}
            />
            {rateType === "single" && (
              <Rate label="Rate (paisa)" name={name("rate")} initial={initial && "rateMinor" in initial ? initial.rateMinor : undefined} />
            )}
          </>
        )}
      </div>
      {basis !== "percentage" && rateType === "slabs" && <SlabFields id={id} initial={initialSlabs} />}
      <details open={initial?.conditions && Object.keys(initial.conditions).length > 0 ? true : undefined}>
        <summary className={styles.disclosure}>Movement conditions</summary>
        <div className={styles.fields}>
          {choices.map(({ name: key, label, options }) => (
            <SelectField
              key={key}
              label={label}
              name={name(key)}
              defaultValue={initial?.conditions?.[key] ?? ""}
              options={[{ value: "", label: "Any" }, ...options.map((value) => ({ value, label: value }))]}
            />
          ))}
          {flags.map(({ name: key, label }) => (
            <SelectField
              key={key}
              label={label}
              name={name(key)}
              defaultValue={String(initial?.conditions?.[key] ?? "")}
              options={[{ value: "", label: "Any" }, { value: "true", label: "Yes" }, { value: "false", label: "No" }]}
            />
          ))}
        </div>
      </details>
      {remove && <Button type="button" onClick={remove}>Remove rule {number}</Button>}
    </fieldset>
  );
}

function Rate({ name, label, initial }: { name: string; label: string; initial?: number }) {
  return <NumberField label={label} type="number" step="1" min="0" required name={name} defaultValue={initial} />;
}

function SlabFields({ id, initial }: {
  id: number; initial?: Extract<TariffRuleInput, { slabs: unknown }>["slabs"];
}) {
  const [bounds, setBounds] = useState<{ key: number; slab?: { upTo: number | null; rateMinor: number } }[]>(() =>
    initial?.slice(0, -1).map((slab, key) => ({ key, slab })) ?? [],
  );
  const nextId = useRef(bounds.length);
  return (
    <fieldset className={styles.fieldset}>
      <legend>Slabs</legend>
      {bounds.map(({ key, slab }, index) => (
        <div className={styles.fields} key={key}>
          <NumberField
            label={`Slab ${index + 1} upper limit (cumulative)`}
            type="number"
            step="any"
            min="0"
            name={`rule-${id}-bound`}
            required
            defaultValue={slab?.upTo ?? undefined}
          />
          <Rate name={`rule-${id}-slab-rate`} label={`Slab ${index + 1} rate (paisa)`} initial={slab?.rateMinor} />
          <Button type="button" onClick={() => setBounds((rows) => rows.filter((row) => row.key !== key))}>
            Remove slab {index + 1}
          </Button>
        </div>
      ))}
      <div className={styles.fields}>
        <Rate name={`rule-${id}-slab-rate`} label="Rate above the last limit (paisa)" initial={initial?.at(-1)?.rateMinor} />
        <Button type="button" onClick={() => {
          const key = nextId.current++;
          setBounds((rows) => [...rows, { key, slab: undefined }]);
        }}>Add slab limit</Button>
      </div>
    </fieldset>
  );
}

export function RuleSummary({ rule }: { rule: TariffRuleInput }) {
  const conditions = [
    ...choices.map(({ name, label }) => rule.conditions?.[name] && `${label}: ${rule.conditions[name]}`),
    ...flags.map(({ name, label }) => {
      const value = rule.conditions?.[name];
      return value === undefined ? undefined : `${label}: ${value ? "yes" : "no"}`;
    }),
  ].filter(Boolean);
  return (
    <>
      <strong>{rule.chargeType}</strong>, {basisLabels[rule.basis]}{" "}
      {"time" in rule && `(${rule.time})`}
      {rule.basis === "percentage"
        ? `, ${rule.rateBps / 100}% ${rule.effect}`
        : "rateMinor" in rule && `, ${rule.rateMinor} paisa`}
      {conditions.length > 0 && <div>{conditions.join(", ")}</div>}
      {"slabs" in rule && (
        <ul>
          {rule.slabs.map((slab) => (
            <li key={slab.upTo ?? "open"}>
              {slab.upTo === null ? "Remaining units" : `Up to ${slab.upTo} cumulative units`}, {slab.rateMinor} paisa
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
