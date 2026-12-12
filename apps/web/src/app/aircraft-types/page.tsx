"use client";

import Link from "next/link";
import { Button, type Column, DataTable, ErrorState, LoadingState, NumberField, TextField, useToast } from "@runwayledger/ui";
import { Screen, Section } from "../screen";
import { type FormEvent, useEffect, useState } from "react";
import {
  type AircraftType,
  type AuditEntry,
  type CreateAircraftTypeInput,
  createAircraftTypeSchema,
  SUPER_ADMIN_ROLE,
} from "@runwayledger/contracts";
import { api, issueMessages } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { AccessLoadError } from "../access-load-error";
import styles from "../screen.module.css";

const cataloguePath = "/aircraft-types";

export default function AircraftTypesPage() {
  const lookup = authClient.useSession();
  const { data: session, isPending } = lookup;

  return (
    <Screen title="Aircraft type catalogue">
      {lookup.error ? <AccessLoadError lookup={lookup} /> : isPending ? (
        <LoadingState label="Loading access…" />
      ) : session ? (
        <Catalogue key={session.user.id} canEdit={session.user.role === SUPER_ADMIN_ROLE} />
      ) : (
        <p><Link href="/sign-in">Sign in</Link> to view the catalogue.</p>
      )}
    </Screen>
  );
}

function Catalogue({ canEdit }: { canEdit: boolean }) {
  const [aircraftTypes, setAircraftTypes] = useState<AircraftType[]>();
  const [editing, setEditing] = useState<AircraftType | null>(null);
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [auditVersion, setAuditVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void api<AircraftType[]>(cataloguePath).then((result) => {
      if (cancelled) return;
      if (result.ok) setAircraftTypes(result.data);
      else setError(result.message);
    }).catch(() => {
      if (!cancelled) setError("Could not load the catalogue.");
    });
    return () => { cancelled = true; };
  }, [attempt]);

  async function save(input: CreateAircraftTypeInput) {
    const path = editing ? `${cataloguePath}/${editing.id}` : cataloguePath;
    setPending(true);
    try {
      const result = await api<AircraftType>(path, { method: editing ? "PATCH" : "POST", body: input });
      if (!result.ok) throw new Error(result.message);

      setAircraftTypes((current) => [
        ...(current ?? []).filter((item) => item.id !== result.data.id),
        result.data,
      ].sort((a, b) => a.icaoCode.localeCompare(b.icaoCode)));
      toast.show({ title: editing ? `Saved ${result.data.icaoCode}.` : `Added ${result.data.icaoCode}.` });
      setEditing(null);
      setAuditVersion((version) => version + 1);
    } finally {
      setPending(false);
    }
  }

  const columns: Column<AircraftType>[] = [
    { key: "icao", header: "ICAO code", rowHeader: true, cell: (item) => item.icaoCode },
    { key: "category", header: "Category", cell: (item) => item.category },
    { key: "mtow", header: "MTOW (kg)", numeric: true, cell: (item) => item.mtowKg.toLocaleString(undefined, { maximumSignificantDigits: 21 }) },
    { key: "seats", header: "Seats", numeric: true, cell: (item) => item.seats.toLocaleString() },
  ];

  return (
    <>
      <Section title="Aircraft types">
        {error ? (
          <ErrorState title="Could not load the catalogue" message={error} onRetry={() => {
            setError(undefined);
            setAttempt((value) => value + 1);
          }} />
        ) : !aircraftTypes ? <LoadingState label="Loading Aircraft types…" /> : (
          <DataTable
            caption="Aircraft types"
            columns={columns}
            rowKey={(item) => item.id}
            state={{ status: "ready", rows: aircraftTypes }}
            empty={{ title: "No Aircraft types have been added.", description: canEdit ? "Add an Aircraft type below." : "A Super Admin can add Aircraft types." }}
            rowActions={canEdit ? (item) => (
              <Button
                type="button"
                size="small"
                disabled={pending}
                aria-label={`Edit ${item.icaoCode}`}
                onClick={() => setEditing(item)}
              >
                Edit
              </Button>
            ) : undefined}
          />
        )}
      </Section>
      {canEdit && aircraftTypes && (
        <>
          <AircraftTypeForm
            key={editing?.id ?? "create"}
            editing={editing}
            pending={pending}
            save={save}
            cancel={() => setEditing(null)}
          />
          <CatalogueAudit version={auditVersion} />
        </>
      )}
    </>
  );
}

function AircraftTypeForm({ editing, pending, save, cancel }: {
  editing: AircraftType | null;
  pending: boolean;
  save: (input: CreateAircraftTypeInput) => Promise<void>;
  cancel: () => void;
}) {
  const [error, setError] = useState<string>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const parsed = createAircraftTypeSchema.safeParse({
      icaoCode: values.get("icaoCode"),
      category: values.get("category"),
      mtowKg: Number(values.get("mtowKg")),
      seats: Number(values.get("seats")),
    });
    if (!parsed.success) {
      setError(issueMessages(parsed.error.issues));
      return;
    }
    setError(undefined);
    try {
      await save(parsed.data);
      if (!editing) form.reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the Aircraft type.");
    }
  }

  return (
    <Section title={editing ? `Edit ${editing.icaoCode}` : "Add an Aircraft type"}>
      <form className={styles.form} onSubmit={(event) => void submit(event)}>
        <fieldset className={styles.fields} disabled={pending}>
          <TextField label="ICAO code" name="icaoCode" defaultValue={editing?.icaoCode} maxLength={4} required />
          <TextField label="Category" name="category" defaultValue={editing?.category} maxLength={80} required />
          <NumberField label="MTOW (kg)" type="number" step="any" name="mtowKg" defaultValue={editing?.mtowKg} required />
          <NumberField label="Seats" type="number" min={0} name="seats" defaultValue={editing?.seats} required />
        </fieldset>
        <div className={styles.actions}>
          <Button type="submit" variant="primary" disabled={pending}>{editing ? "Save changes" : "Add Aircraft type"}</Button>
          {editing && <Button type="button" onClick={cancel} disabled={pending}>Cancel</Button>}
        </div>
        {error && <p role="alert">{error}</p>}
      </form>
    </Section>
  );
}

function CatalogueAudit({ version }: { version: number }) {
  const [attempt, setAttempt] = useState(0);
  const [entries, setEntries] = useState<AuditEntry[]>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    void api<AuditEntry[]>(`${cataloguePath}/audit-log`).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setEntries(result.data);
        setError(undefined);
      } else setError(result.message);
    }).catch(() => {
      if (!cancelled) setError("Could not load the audit log.");
    });
    return () => { cancelled = true; };
  }, [version, attempt]);

  const columns: Column<AuditEntry>[] = [
    { key: "action", header: "Change", rowHeader: true, cell: (entry) => {
      const code = createAircraftTypeSchema.shape.icaoCode.safeParse(
        entry.after && typeof entry.after === "object" && "icaoCode" in entry.after ? entry.after.icaoCode : undefined,
      );
      return `${entry.action === "create" ? "Added" : "Changed"} ${code.success ? code.data : "Aircraft type"}`;
    } },
    { key: "actor", header: "Changed by", cell: (entry) => <span className={styles.wrap}>{entry.actorName}</span> },
    { key: "time", header: "Time", cell: (entry) => <time dateTime={entry.occurredAt}>{new Date(entry.occurredAt).toLocaleString()}</time> },
    { key: "details", header: "Details", cell: (entry) => (
      <details>
        <summary className={styles.disclosure}>Before and after</summary>
        <dl className={styles.auditDetails}>
          <dt>Before</dt>
          <dd><pre>{entry.before === null ? "No prior record" : JSON.stringify(entry.before, null, 2)}</pre></dd>
          <dt>After</dt>
          <dd><pre>{JSON.stringify(entry.after, null, 2)}</pre></dd>
        </dl>
      </details>
    ) },
  ];
  return (
    <Section title="Catalogue audit log">
      {error ? (
        <ErrorState title="Could not load the audit log" message={error} onRetry={() => {
          setError(undefined);
          setAttempt((value) => value + 1);
        }} />
      ) : !entries ? <LoadingState label="Loading the audit log…" /> : (
        <DataTable
          caption="Catalogue audit log"
          columns={columns}
          state={{ status: "ready", rows: entries }}
          rowKey={(entry) => entry.id}
          empty={{ title: "No catalogue changes yet.", description: "Saved Aircraft type changes appear here." }}
        />
      )}
    </Section>
  );
}
