"use client";

import Link from "next/link";
import { Button, type Column, DataTable, ErrorState, LoadingState, SelectField, Tabs, TextField, useToast } from "@runwayledger/ui";
import { DestructiveAction } from "../destructive-action";
import { Screen, Section } from "../screen";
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
import styles from "../screen.module.css";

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
    <Screen title="Stands, Operators and aircraft">
      {session.isPending || airport.isPending || role.isPending ? (
        <LoadingState label="Loading Airport access…" />
      ) : session.data && airport.data && role.data?.role === AIRPORT_ADMIN_ROLE ? (
        <AirportRegistry
          key={`${airport.data.id}:${session.data.user.id}`}
          airportId={airport.data.id}
          airportName={airport.data.name}
        />
      ) : (
        <p>Only an Airport Admin can manage records at the active Airport.</p>
      )}
    </Screen>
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
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState("stands");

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
  }, [path, attempt]);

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

  if (error) return <ErrorState title="Could not load Airport records" message={error} onRetry={() => {
    setError(undefined);
    setAttempt((value) => value + 1);
  }} />;
  if (!registry) return <LoadingState label="Loading Airport records…" />;

  const activeOperators = registry.operators.filter((operator) => !operator.retiredAt);
  const canRegisterAircraft = activeOperators.length > 0 && registry.aircraftTypes.length > 0;

  const standColumns: Column<Stand>[] = [
    { key: "stand", header: "Stand", rowHeader: true, cell: (stand) => stand.designator },
  ];
  const operatorColumns: Column<Operator>[] = [
    { key: "operator", header: "Operator", rowHeader: true, cell: (operator) => operator.name },
    { key: "codes", header: "ICAO / IATA", cell: (operator) => [operator.icaoCode, operator.iataCode].filter(Boolean).join(" / ") },
    { key: "currency", header: "Billing currency", cell: (operator) => operator.billingCurrency },
    { key: "contact", header: "Billing contact", cell: (operator) => <span className={styles.wrap}>{operator.billingContact}</span> },
  ];
  const aircraftColumns: Column<Aircraft>[] = [
    { key: "registration", header: "Registration", rowHeader: true, cell: (aircraft) => aircraft.registration },
    { key: "type", header: "Aircraft type", cell: (aircraft) => registry.aircraftTypes.find((item) => item.id === aircraft.aircraftTypeId)?.icaoCode ?? "Unknown Aircraft type" },
    { key: "operator", header: "Operator", cell: (aircraft) => registry.operators.find((item) => item.id === aircraft.operatorId)?.name ?? "Unknown Operator" },
  ];

  // Keep each editor mounted when switching registry tabs so its draft survives.
  const panels = (
    <>
      <div hidden={selected !== "stands"}>
        <RegistrySection
          title="Stands" label="stand" resource="stands" rows={registry.stands} columns={standColumns} pending={pending} save={save}
          describe={(stand) => stand.designator}
          parse={(data) => standInputSchema.safeParse({ designator: data.get("designator") })}
          fields={(stand) => <TextField label="Designator" name="designator" defaultValue={stand?.designator} required />}
        />
      </div>
      <div hidden={selected !== "operators"}>
        <RegistrySection
          title="Operators" label="Operator" resource="operators" rows={registry.operators} columns={operatorColumns} pending={pending} save={save}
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
      </div>
      <div hidden={selected !== "aircraft"}>
        <RegistrySection
          title="Aircraft" label="aircraft" resource="aircraft" rows={registry.aircraft} columns={aircraftColumns} pending={pending} save={save}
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
              <TextField label="Registration" name="registration" defaultValue={aircraft?.registration} required />
              <SelectField
                label="Aircraft type"
                name="aircraftTypeId"
                defaultValue={aircraft?.aircraftTypeId ?? ""}
                required
                placeholder="Choose an Aircraft type"
                options={registry.aircraftTypes.map((type) => ({ value: type.id, label: `${type.icaoCode}, ${type.category}` }))}
              />
              <SelectField
                label="Operator"
                name="operatorId"
                defaultValue={aircraft?.operatorId ?? ""}
                required
                placeholder="Choose an Operator"
                options={activeOperators.map((operator) => ({ value: operator.id, label: `${operator.name} (${operator.icaoCode})` }))}
              />
            </>
          )}
        />
        {!canRegisterAircraft && <p>Aircraft registration requires an active Operator and an Aircraft type.</p>}
      </div>
    </>
  );

  return (
    <>
      <div className={styles.meta}>
        <span>{airportName}</span>
        <Link href="/configuration#audit-log">Airport audit log</Link>
      </div>
      <Section title="Registry">
        <Tabs label="Registry" value={selected} onChange={setSelected} tabs={[
          { id: "stands", label: "Stands", content: panels },
          { id: "operators", label: "Operators", content: panels },
          { id: "aircraft", label: "Aircraft", content: panels },
        ]} />
      </Section>
    </>
  );
}

function OperatorFields({ operator }: { operator?: Operator }) {
  return (
    <>
      <TextField label="Name" name="name" defaultValue={operator?.name} required />
      <TextField label="ICAO code" name="icaoCode" defaultValue={operator?.icaoCode} minLength={3} maxLength={3} required />
      <TextField label="IATA code (optional)" name="iataCode" defaultValue={operator?.iataCode ?? ""} maxLength={2} />
      <TextField label="Billing contact" name="billingContact" defaultValue={operator?.billingContact} required />
      <SelectField
        label="Operator type"
        name="type"
        defaultValue={operator?.type ?? "domestic"}
        options={[{ value: "domestic", label: "Domestic" }, { value: "international", label: "International" }]}
      />
      <SelectField
        label="Billing currency"
        name="billingCurrency"
        defaultValue={operator?.billingCurrency ?? ""}
        options={[
          { value: "", label: "Default for Operator type" },
          ...BILLING_CURRENCIES.map((currency) => ({ value: currency, label: currency })),
        ]}
      />
    </>
  );
}

function RegistrySection<T extends RecordStatus>({
  title, label, resource, rows, columns, pending, save, describe, parse, fields, createDisabled = false,
}: {
  title: string;
  label: string;
  resource: Resource;
  rows: T[];
  columns: Column<T>[];
  pending: boolean;
  save: Save;
  describe: (record: T) => string;
  parse: (data: FormData) => ParseResult;
  fields: (record?: T) => ReactNode;
  createDisabled?: boolean;
}) {
  const [editingId, setEditingId] = useState<string>();
  const toast = useToast();
  const active = rows.filter((row) => !row.retiredAt);
  const retired = rows.filter((row) => row.retiredAt);
  const editing = active.find((row) => row.id === editingId);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const parsed = parse(new FormData(form));
    if (!parsed.success) {
      toast.show({ title: issueMessages(parsed.error.issues), tone: "error" });
      return;
    }
    try {
      await save(resource, editing ? `/${editing.id}` : "", editing ? "PATCH" : "POST", parsed.data);
      toast.show({ title: editing ? "Changes saved." : "Record added." });
      setEditingId(undefined);
      if (!editing) form.reset();
    } catch (cause) {
      toast.show({ title: cause instanceof Error ? cause.message : "Could not save the record.", tone: "error" });
    }
  }

  async function retire(row: T) {
    try {
      await save(resource, `/${row.id}/retire`, "POST");
      if (editingId === row.id) setEditingId(undefined);
      toast.show({ title: "Record retired." });
    } catch (cause) {
      toast.show({ title: cause instanceof Error ? cause.message : "Could not retire the record.", tone: "error" });
    }
  }

  return (
    <div className={styles.stack}>
      <DataTable
        caption={title}
        columns={columns}
        rowKey={(record) => record.id}
        state={{ status: "ready", rows: active }}
        empty={{ title: "No active records.", description: createDisabled ? "Add an active Operator and an Aircraft type first." : "Add a record below." }}
        rowActions={(row) => (
          <div className={styles.actions}>
            <Button type="button" size="small" disabled={pending} aria-label={`Edit ${describe(row)}`} onClick={() => setEditingId(row.id)}>
              Edit
            </Button>
            <DestructiveAction
              size="small"
              disabled={pending}
              aria-label={`Retire ${describe(row)}`}
              title={`Retire ${describe(row)}?`}
              confirmLabel="Retire record"
              description="The record will be hidden from new work. Its history is kept."
              onClick={() => void retire(row)}
            >
              Retire
            </DestructiveAction>
          </div>
        )}
      />
      {retired.length > 0 && (
        <details>
          <summary className={styles.disclosure}>Retired {title.toLowerCase()}</summary>
          <DataTable caption={`Retired ${title.toLowerCase()}`} columns={columns} state={{ status: "ready", rows: retired }} rowKey={(record) => record.id} />
        </details>
      )}
      {(editing || !createDisabled) && (
        <form className={styles.form} key={editing?.id ?? "create"} onSubmit={(event) => void submit(event)}>
          <h3>{editing ? `Edit ${label}` : `Add ${label === "stand" ? "a" : "an"} ${label}`}</h3>
          <fieldset className={styles.fields} disabled={pending}>
            {fields(editing)}
          </fieldset>
          <div className={styles.actions}>
            <Button type="submit" variant="primary" disabled={pending}>{editing ? "Save changes" : "Add record"}</Button>
            {editing && <Button type="button" disabled={pending} onClick={() => setEditingId(undefined)}>Cancel</Button>}
          </div>
        </form>
      )}
    </div>
  );
}
