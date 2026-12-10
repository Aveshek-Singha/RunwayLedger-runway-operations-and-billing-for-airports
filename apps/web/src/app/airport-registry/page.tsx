"use client";

import Link from "next/link";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import {
  AIRPORT_ADMIN_ROLE,
  type Aircraft,
  type AircraftType,
  aircraftInputSchema,
  BILLING_CURRENCIES,
  type Operator,
  operatorInputSchema,
  type Stand,
  standInputSchema,
} from "@runwayledger/contracts";
import { api, issueMessages } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import styles from "../configuration/configuration.module.css";

type RecordStatus = { id: string; retiredAt: string | null };
type Registry = { stands: Stand[]; operators: Operator[]; aircraft: Aircraft[]; aircraftTypes: AircraftType[] };
type Resource = "stands" | "operators" | "aircraft";
type ParseResult = { success: true; data: object } | { success: false; error: { issues: readonly { message: string }[] } };
type Save = (resource: Resource, path: string, method: "POST" | "PATCH", body?: object) => Promise<void>;

export default function AirportRegistryPage() {
  const session = authClient.useSession();
  const airport = authClient.useActiveOrganization();
  const role = authClient.useActiveMemberRole();

  return (
    <main className={styles.page}>
      <Link href="/">Home</Link>
      <h1>Stands, Operators and aircraft</h1>
      {session.isPending || airport.isPending || role.isPending ? (
        <p>Loading Airport access…</p>
      ) : session.data && airport.data && role.data?.role === AIRPORT_ADMIN_ROLE ? (
        <AirportRegistry
          key={`${airport.data.id}:${session.data.user.id}`}
          airportId={airport.data.id}
          airportName={airport.data.name}
        />
      ) : (
        <p>Only an Airport Admin can manage records at the active Airport.</p>
      )}
    </main>
  );
}

async function read<T>(path: string): Promise<T> {
  const result = await api<T>(path);
  if (!result.ok) throw new Error(result.message);
  return result.data;
}

function AirportRegistry({ airportId, airportName }: { airportId: string; airportName: string }) {
  const path = `/airports/${airportId}`;
  const [registry, setRegistry] = useState<Registry>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      read<Stand[]>(`${path}/stands?includeRetired=true`),
      read<Operator[]>(`${path}/operators?includeRetired=true`),
      read<Aircraft[]>(`${path}/aircraft?includeRetired=true`),
      read<AircraftType[]>("/aircraft-types"),
    ]).then(([stands, operators, aircraft, aircraftTypes]) => {
      if (!cancelled) setRegistry({ stands, operators, aircraft, aircraftTypes });
    }).catch((cause: unknown) => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : "Could not load Airport records.");
    });
    return () => { cancelled = true; };
  }, [path]);

  const save: Save = async (resource, command, method, body) => {
    setPending(true);
    try {
      const result = await api(`${path}/${resource}${command}`, { method, body });
      if (!result.ok) throw new Error(result.message);
      const rows = await read<Registry[Resource]>(`${path}/${resource}?includeRetired=true`).catch(() => null);
      if (rows) setRegistry((current) => current && { ...current, [resource]: rows });
      else setError("The change was saved. Refresh the page to reload the registry.");
    } finally {
      setPending(false);
    }
  };

  if (error) return <p role="alert">{error}</p>;
  if (!registry) return <p>Loading Airport records…</p>;

  const activeOperators = registry.operators.filter((operator) => !operator.retiredAt);
  const canRegisterAircraft = activeOperators.length > 0 && registry.aircraftTypes.length > 0;

  return (
    <>
      <p>{airportName} · <Link href="/configuration#audit-log">Airport audit log</Link></p>
      <RegistrySection
        title="Stands" label="stand" resource="stands" rows={registry.stands} pending={pending} save={save}
        describe={(stand) => stand.designator}
        parse={(data) => standInputSchema.safeParse({ designator: data.get("designator") })}
        fields={(stand) => <label>Designator <input name="designator" defaultValue={stand?.designator} required /></label>}
      />
      <RegistrySection
        title="Operators" label="Operator" resource="operators" rows={registry.operators} pending={pending} save={save}
        describe={(operator) => `${operator.name} (${operator.icaoCode}${operator.iataCode ? ` / ${operator.iataCode}` : ""}) · ${operator.billingCurrency} · ${operator.billingContact}`}
        parse={(data) => operatorInputSchema.safeParse({
          name: data.get("name"),
          icaoCode: data.get("icaoCode"),
          iataCode: data.get("iataCode") || null,
          billingContact: data.get("billingContact"),
          type: data.get("type"),
          billingCurrency: data.get("billingCurrency") || null,
        })}
        fields={(operator) => <OperatorFields operator={operator} />}
      />
      <RegistrySection
        title="Aircraft" label="aircraft" resource="aircraft" rows={registry.aircraft} pending={pending} save={save}
        describe={(aircraft) => {
          const type = registry.aircraftTypes.find((item) => item.id === aircraft.aircraftTypeId);
          const operator = registry.operators.find((item) => item.id === aircraft.operatorId);
          return `${aircraft.registration} · ${type?.icaoCode ?? "Unknown Aircraft type"} · ${operator?.name ?? "Unknown Operator"}`;
        }}
        createDisabled={!canRegisterAircraft}
        parse={(data) => aircraftInputSchema.safeParse({
          registration: data.get("registration"),
          aircraftTypeId: data.get("aircraftTypeId"),
          operatorId: data.get("operatorId"),
        })}
        fields={(aircraft) => (
          <>
            <label>Registration <input name="registration" defaultValue={aircraft?.registration} required /></label>
            <label>
              Aircraft type{" "}
              <select name="aircraftTypeId" defaultValue={aircraft?.aircraftTypeId ?? ""} required>
                <option value="" disabled>Choose an Aircraft type</option>
                {registry.aircraftTypes.map((type) => (
                  <option key={type.id} value={type.id}>{type.icaoCode} · {type.category}</option>
                ))}
              </select>
            </label>
            <label>
              Operator{" "}
              <select name="operatorId" defaultValue={aircraft?.operatorId ?? ""} required>
                <option value="" disabled>Choose an Operator</option>
                {activeOperators.map((operator) => (
                  <option key={operator.id} value={operator.id}>{operator.name} ({operator.icaoCode})</option>
                ))}
              </select>
            </label>
          </>
        )}
      />
      {!canRegisterAircraft && <p>Aircraft registration requires an active Operator and an Aircraft type.</p>}
    </>
  );
}

function OperatorFields({ operator }: { operator?: Operator }) {
  return (
    <>
      <label>Name <input name="name" defaultValue={operator?.name} required /></label>
      <label>ICAO code <input name="icaoCode" defaultValue={operator?.icaoCode} minLength={3} maxLength={3} required /></label>
      <label>IATA code (optional) <input name="iataCode" defaultValue={operator?.iataCode ?? ""} maxLength={2} /></label>
      <label>Billing contact <input name="billingContact" defaultValue={operator?.billingContact} required /></label>
      <label>
        Operator type{" "}
        <select name="type" defaultValue={operator?.type ?? "domestic"}>
          <option value="domestic">Domestic</option>
          <option value="international">International</option>
        </select>
      </label>
      <label>
        Billing currency{" "}
        <select name="billingCurrency" defaultValue={operator?.billingCurrency ?? ""}>
          <option value="">Default for Operator type</option>
          {BILLING_CURRENCIES.map((currency) => <option key={currency}>{currency}</option>)}
        </select>
      </label>
    </>
  );
}

function RegistrySection<T extends RecordStatus>({
  title, label, resource, rows, pending, save, describe, parse, fields, createDisabled = false,
}: {
  title: string;
  label: string;
  resource: Resource;
  rows: T[];
  pending: boolean;
  save: Save;
  describe: (record: T) => string;
  parse: (data: FormData) => ParseResult;
  fields: (record?: T) => ReactNode;
  createDisabled?: boolean;
}) {
  const [editingId, setEditingId] = useState<string>();
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean }>();
  const active = rows.filter((row) => !row.retiredAt);
  const retired = rows.filter((row) => row.retiredAt);
  const editing = active.find((row) => row.id === editingId);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const parsed = parse(new FormData(form));
    if (!parsed.success) {
      setFeedback({ message: issueMessages(parsed.error.issues), error: true });
      return;
    }
    try {
      await save(resource, editing ? `/${editing.id}` : "", editing ? "PATCH" : "POST", parsed.data);
      setFeedback({ message: editing ? "Changes saved." : "Record added." });
      setEditingId(undefined);
      if (!editing) form.reset();
    } catch (cause) {
      setFeedback({ message: cause instanceof Error ? cause.message : "Could not save the record.", error: true });
    }
  }

  async function retire(row: T) {
    try {
      await save(resource, `/${row.id}/retire`, "POST");
      if (editingId === row.id) setEditingId(undefined);
      setFeedback({ message: "Record retired." });
    } catch (cause) {
      setFeedback({ message: cause instanceof Error ? cause.message : "Could not retire the record.", error: true });
    }
  }

  return (
    <section className={styles.section}>
      <h2>{title}</h2>
      {feedback && <p role={feedback.error ? "alert" : "status"}>{feedback.message}</p>}
      {active.length ? (
        <ul className={styles.rows}>
          {active.map((row) => (
            <li key={row.id}>
              <span>{describe(row)}</span>
              <button type="button" disabled={pending} aria-label={`Edit ${describe(row)}`} onClick={() => setEditingId(row.id)}>
                Edit
              </button>
              <button type="button" disabled={pending} aria-label={`Retire ${describe(row)}`} onClick={() => void retire(row)}>
                Retire
              </button>
            </li>
          ))}
        </ul>
      ) : <p>No active records.</p>}
      {retired.length > 0 && (
        <details>
          <summary>Retired {title.toLowerCase()}</summary>
          <ul>{retired.map((row) => <li key={row.id}>{describe(row)}</li>)}</ul>
        </details>
      )}
      {(editing || !createDisabled) && (
        <form key={editing?.id ?? "create"} onSubmit={(event) => void submit(event)}>
          <h3>{editing ? `Edit ${label}` : `Add ${label === "stand" ? "a" : "an"} ${label}`}</h3>
          <fieldset className={styles.controls} disabled={pending}>
            {fields(editing)}
            <button type="submit">{editing ? "Save changes" : "Add record"}</button>
            {editing && <button type="button" onClick={() => setEditingId(undefined)}>Cancel</button>}
          </fieldset>
        </form>
      )}
    </section>
  );
}
