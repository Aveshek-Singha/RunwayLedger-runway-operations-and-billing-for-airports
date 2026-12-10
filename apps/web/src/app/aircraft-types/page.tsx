"use client";

import Link from "next/link";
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
import styles from "./catalogue.module.css";

const cataloguePath = "/aircraft-types";

export default function AircraftTypesPage() {
  const { data: session, isPending } = authClient.useSession();

  return (
    <main className={styles.page}>
      <Link href="/">Home</Link>
      <h1>Aircraft type catalogue</h1>
      {isPending ? (
        <p>Loading access…</p>
      ) : session ? (
        <Catalogue key={session.user.id} canEdit={session.user.role === SUPER_ADMIN_ROLE} />
      ) : (
        <p><Link href="/sign-in">Sign in</Link> to view the catalogue.</p>
      )}
    </main>
  );
}

function Catalogue({ canEdit }: { canEdit: boolean }) {
  const [aircraftTypes, setAircraftTypes] = useState<AircraftType[]>();
  const [editing, setEditing] = useState<AircraftType | null>(null);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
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
  }, []);

  async function save(input: CreateAircraftTypeInput) {
    const path = editing ? `${cataloguePath}/${editing.id}` : cataloguePath;
    setPending(true);
    setNotice(undefined);
    try {
      const result = await api<AircraftType>(path, { method: editing ? "PATCH" : "POST", body: input });
      if (!result.ok) throw new Error(result.message);

      setAircraftTypes((current) => [
        ...(current ?? []).filter((item) => item.id !== result.data.id),
        result.data,
      ].sort((a, b) => a.icaoCode.localeCompare(b.icaoCode)));
      setNotice(editing ? `Saved ${result.data.icaoCode}.` : `Added ${result.data.icaoCode}.`);
      setEditing(null);
      setAuditVersion((version) => version + 1);
    } finally {
      setPending(false);
    }
  }

  if (error) return <p role="alert">{error}</p>;
  if (!aircraftTypes) return <p>Loading Aircraft types…</p>;

  return (
    <>
      {notice && <p role="status">{notice}</p>}
      {aircraftTypes.length === 0 ? <p>No Aircraft types have been added.</p> : (
        <div className={styles.table}>
          <table>
            <thead>
              <tr>
                <th scope="col">ICAO code</th>
                <th scope="col">Category</th>
                <th scope="col">MTOW (kg)</th>
                <th scope="col">Seats</th>
                {canEdit && <th scope="col">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {aircraftTypes.map((item) => (
                <tr key={item.id}>
                  <th scope="row">{item.icaoCode}</th>
                  <td>{item.category}</td>
                  <td>{item.mtowKg.toLocaleString(undefined, { maximumSignificantDigits: 21 })}</td>
                  <td>{item.seats.toLocaleString()}</td>
                  {canEdit && (
                    <td>
                      <button
                        type="button"
                        disabled={pending}
                        aria-label={`Edit ${item.icaoCode}`}
                        onClick={() => setEditing(item)}
                      >
                        Edit
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {canEdit && (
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
    <form className={styles.section} onSubmit={(event) => void submit(event)}>
      <h2>{editing ? `Edit ${editing.icaoCode}` : "Add an Aircraft type"}</h2>
      <fieldset className={styles.fields} disabled={pending}>
        <label>ICAO code <input name="icaoCode" defaultValue={editing?.icaoCode} maxLength={4} required /></label>
        <label>Category <input name="category" defaultValue={editing?.category} maxLength={80} required /></label>
        <label>MTOW (kg) <input type="number" step="any" name="mtowKg" defaultValue={editing?.mtowKg} required /></label>
        <label>Seats <input type="number" min={0} name="seats" defaultValue={editing?.seats} required /></label>
        <div className={styles.actions}>
          <button type="submit">{editing ? "Save changes" : "Add Aircraft type"}</button>
          {editing && <button type="button" onClick={cancel}>Cancel</button>}
        </div>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

function CatalogueAudit({ version }: { version: number }) {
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
  }, [version]);

  return (
    <section className={styles.section}>
      <h2>Catalogue audit log</h2>
      {error && <p role="alert">{error}</p>}
      {!entries && !error && <p>Loading the audit log…</p>}
      {entries?.length === 0 && <p>No catalogue changes yet.</p>}
      {entries?.map((entry) => {
        const code = createAircraftTypeSchema.shape.icaoCode.safeParse(
          entry.after && typeof entry.after === "object" && "icaoCode" in entry.after ? entry.after.icaoCode : undefined,
        );
        return (
          <details key={entry.id}>
            <summary>
              {entry.action === "create" ? "Added" : "Changed"} {code.success ? code.data : "Aircraft type"} ·{" "}
              {entry.actorName} · <time dateTime={entry.occurredAt}>{new Date(entry.occurredAt).toLocaleString()}</time>
            </summary>
            <dl>
              <dt>Before</dt>
              <dd><pre>{entry.before === null ? "No prior record" : JSON.stringify(entry.before, null, 2)}</pre></dd>
              <dt>After</dt>
              <dd><pre>{JSON.stringify(entry.after, null, 2)}</pre></dd>
            </dl>
          </details>
        );
      })}
    </section>
  );
}
