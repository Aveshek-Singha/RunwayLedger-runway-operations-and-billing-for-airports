"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";
import {
  AIRPORT_ADMIN_ROLE,
  type AuditEntry,
  changeRunwayStatusSchema,
  createRunwaySchema,
  type OperatingHours,
  type OperatingWindow,
  RUNWAY_STATUSES,
  type Runway,
  type RunwayStatus,
  type RunwayStatusChange,
  setOperatingHoursSchema,
} from "@runwayledger/contracts";
import { api, issueMessages } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import styles from "./configuration.module.css";

const statusLabels: Record<RunwayStatus, string> = { open: "Open", closed: "Closed", maintenance: "Maintenance" };
const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const auditActions: Record<AuditEntry["action"], string> = {
  create: "Created",
  change: "Changed",
  retire: "Retired",
};

type Configuration = { runways: Runway[]; hours: OperatingHours; audit: AuditEntry[] };
type Feedback = { text: string; error?: boolean };
type Save = (
  path: string,
  init: { method: "POST" | "PATCH" | "PUT"; body?: unknown },
  message: string,
) => Promise<boolean>;

export default function ConfigurationPage() {
  const session = authClient.useSession();
  const airport = authClient.useActiveOrganization();
  const role = authClient.useActiveMemberRole();
  const loading = session.isPending || airport.isPending || role.isPending;

  return (
    <main className={styles.page}>
      <Link href="/">Home</Link>
      <h1>Runways and operating hours</h1>
      {loading ? (
        <p>Loading Airport access…</p>
      ) : session.data && airport.data && role.data?.role ? (
        <AirportConfiguration
          key={`${airport.data.id}:${session.data.user.id}:${role.data.role}`}
          airportId={airport.data.id}
          airportName={airport.data.name}
          canEdit={role.data.role === AIRPORT_ADMIN_ROLE}
        />
      ) : (
        <p>Sign in and choose an Airport to view its configuration.</p>
      )}
    </main>
  );
}

async function loadConfiguration(path: string, canEdit: boolean): Promise<Configuration> {
  const [runways, hours, audit] = await Promise.all([
    api<Runway[]>(`${path}/runways?includeRetired=true`),
    api<OperatingHours>(`${path}/operating-hours`),
    canEdit ? api<AuditEntry[]>(`${path}/audit-log`) : null,
  ]);
  if (!runways.ok) throw new Error(runways.message);
  if (!hours.ok) throw new Error(hours.message);
  if (audit && !audit.ok) throw new Error(audit.message);
  return { runways: runways.data, hours: hours.data, audit: audit?.data ?? [] };
}

function AirportConfiguration({
  airportId,
  airportName,
  canEdit,
}: {
  airportId: string;
  airportName: string;
  canEdit: boolean;
}) {
  const path = `/airports/${airportId}`;
  const [configuration, setConfiguration] = useState<Configuration | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadConfiguration(path, canEdit)
      .then((data) => {
        if (!cancelled) setConfiguration(data);
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "Could not load configuration.";
        if (!cancelled) setFeedback({ text: message, error: true });
      });
    return () => {
      cancelled = true;
    };
  }, [path, canEdit]);

  const save: Save = async (route, init, message) => {
    setPending(true);
    setFeedback(null);
    try {
      const result = await api(`${path}${route}`, init);
      if (!result.ok) {
        setFeedback({ text: result.message, error: true });
        return false;
      }
      try {
        setConfiguration(await loadConfiguration(path, canEdit));
        setFeedback({ text: message });
      } catch {
        setFeedback({ text: `${message} Refresh the page to reload the configuration.`, error: true });
      }
      return true;
    } catch {
      setFeedback({ text: "Could not save the change. Try again.", error: true });
      return false;
    } finally {
      setPending(false);
    }
  };
  const showError = (message: string) => setFeedback({ text: message, error: true });

  return (
    <>
      <p>{airportName}</p>
      {feedback && <p className={styles.notice} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
      {!configuration && !feedback && <p>Loading configuration…</p>}
      {configuration && (
        <>
          <RunwaySettings
            runways={configuration.runways}
            timezone={configuration.hours.timezone}
            path={path}
            canEdit={canEdit}
            pending={pending}
            save={save}
            showError={showError}
          />
          <OperatingHoursSettings
            key={JSON.stringify(configuration.hours)}
            hours={configuration.hours}
            canEdit={canEdit}
            pending={pending}
            save={save}
            showError={showError}
          />
          {canEdit && <AuditLog configuration={configuration} />}
        </>
      )}
    </>
  );
}

function RunwaySettings({
  runways,
  timezone,
  path,
  canEdit,
  pending,
  save,
  showError,
}: {
  runways: Runway[];
  timezone: string;
  path: string;
  canEdit: boolean;
  pending: boolean;
  save: Save;
  showError: (message: string) => void;
}) {
  const active = runways.filter((runway) => !runway.retiredAt);
  const retired = runways.filter((runway) => runway.retiredAt);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const parsed = createRunwaySchema.safeParse({ designator: data.get("designator"), status: data.get("status") });
    if (!parsed.success) {
      showError(issueMessages(parsed.error.issues));
      return;
    }
    const saved = await save(
      "/runways",
      { method: "POST", body: parsed.data },
      `Created runway ${parsed.data.designator}.`,
    );
    if (saved) form.reset();
  }

  async function changeStatus(event: FormEvent<HTMLFormElement>, runway: Runway) {
    event.preventDefault();
    const parsed = changeRunwayStatusSchema.safeParse({ status: new FormData(event.currentTarget).get("status") });
    if (!parsed.success) {
      showError(issueMessages(parsed.error.issues));
      return;
    }
    const status = statusLabels[parsed.data.status].toLowerCase();
    await save(
      `/runways/${runway.id}/status`,
      { method: "PATCH", body: parsed.data },
      `Runway ${runway.designator} is ${status}.`,
    );
  }

  return (
    <section className={styles.section}>
      <h2>Runways</h2>
      {active.length ? (
        <ul className={styles.rows}>
          {active.map((runway) => (
            <li key={runway.id}>
              <strong>{runway.designator}</strong>
              {canEdit ? (
                <>
                  <form className={styles.controls} onSubmit={(event) => void changeStatus(event, runway)}>
                    <select
                      aria-label={`Status for ${runway.designator}`}
                      key={runway.status}
                      name="status"
                      defaultValue={runway.status}
                      disabled={pending}
                    >
                      <StatusOptions />
                    </select>
                    <button type="submit" disabled={pending} aria-label={`Save status for ${runway.designator}`}>
                      Save status
                    </button>
                  </form>
                  <button
                    type="button"
                    disabled={pending}
                    aria-label={`Retire runway ${runway.designator}`}
                    onClick={() => void save(
                      `/runways/${runway.id}/retire`,
                      { method: "POST" },
                      `Retired runway ${runway.designator}.`,
                    )}
                  >
                    Retire
                  </button>
                </>
              ) : <span>{statusLabels[runway.status]}</span>}
              <RunwayHistory
                key={`${runway.statusChangedAt}:${runway.status}`}
                runway={runway}
                path={path}
                timezone={timezone}
              />
            </li>
          ))}
        </ul>
      ) : <p>No active runways.</p>}
      {retired.length > 0 && (
        <details>
          <summary>Retired runways</summary>
          <ul className={styles.rows}>
            {retired.map((runway) => (
              <li key={runway.id}>
                <strong>{runway.designator}</strong>
                {runway.retiredAt && <span>Retired <LocalTime value={runway.retiredAt} timezone={timezone} /></span>}
                <RunwayHistory runway={runway} path={path} timezone={timezone} />
              </li>
            ))}
          </ul>
        </details>
      )}
      {canEdit && (
        <form onSubmit={(event) => void create(event)}>
          <h3>Add a runway</h3>
          <fieldset className={styles.controls} disabled={pending}>
            <label>Designator <input name="designator" placeholder="09L/27R" maxLength={16} required /></label>
            <label>Initial status <select name="status" defaultValue="open"><StatusOptions /></select></label>
            <button type="submit">Add runway</button>
          </fieldset>
        </form>
      )}
    </section>
  );
}

function StatusOptions() {
  return RUNWAY_STATUSES.map((status) => <option key={status} value={status}>{statusLabels[status]}</option>);
}

function RunwayHistory({ runway, path, timezone }: { runway: Runway; path: string; timezone: string }) {
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<RunwayStatusChange[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    setOpen(!open);
    if (open || history) return;
    setError(null);
    try {
      const result = await api<RunwayStatusChange[]>(`${path}/runways/${runway.id}/history`);
      if (result.ok) setHistory(result.data);
      else setError(result.message);
    } catch {
      setError("Could not load runway history.");
    }
  }

  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`Status history for ${runway.designator}`}
        onClick={() => void toggle()}
      >
        {open ? "Hide status history" : "Status history"}
      </button>
      {open && (
        error ? <p role="alert">{error}</p> : history ? (
          <ol>
            {history.map((change, index) => (
              <li key={index}>
                {statusLabels[change.status]} at <LocalTime value={change.changedAt} timezone={timezone} />
              </li>
            ))}
          </ol>
        ) : <p>Loading status history…</p>
      )}
    </div>
  );
}

function OperatingHoursSettings({
  hours,
  canEdit,
  pending,
  save,
  showError,
}: {
  hours: OperatingHours;
  canEdit: boolean;
  pending: boolean;
  save: Save;
  showError: (message: string) => void;
}) {
  const [draft, setDraft] = useState(() => (hours.windows ?? []).map((window, id) => ({ ...window, id })));
  const nextId = useRef(draft.length);

  function update(id: number, values: Partial<OperatingWindow>) {
    setDraft((current) => current.map((window) => window.id === id ? { ...window, ...values } : window));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = setOperatingHoursSchema.safeParse({ windows: draft });
    if (!parsed.success) {
      showError(issueMessages(parsed.error.issues));
      return;
    }
    await save("/operating-hours", { method: "PUT", body: parsed.data }, "Saved operating hours.");
  }

  return (
    <section className={styles.section}>
      <h2>Operating hours</h2>
      <p>Airport local time ({hours.timezone})</p>
      {hours.windows === null ? <p>No active schedule.</p> : hours.windows.length === 0 ? (
        <p>Closed every day.</p>
      ) : (
        <ul>
          {hours.windows.map((window) => (
            <li key={`${window.weekday}:${window.opensAt}`}>
              {weekdays[window.weekday - 1]} {window.opensAt}–{window.closesAt}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <form onSubmit={(event) => void submit(event)}>
          <h3>Set operating hours</h3>
          <p>Use 24:00 for midnight. Split overnight hours at midnight. An empty schedule closes every day.</p>
          <fieldset disabled={pending}>
            {draft.map((window, index) => (
              <div className={styles.controls} key={window.id}>
                <select
                  aria-label={`Day for window ${index + 1}`}
                  value={window.weekday}
                  onChange={(event) => update(window.id, { weekday: Number(event.target.value) })}
                >
                  {weekdays.map((day, i) => <option key={day} value={i + 1}>{day}</option>)}
                </select>
                <label>
                  Opens <input value={window.opensAt} required
                    onChange={(event) => update(window.id, { opensAt: event.target.value })} />
                </label>
                <label>
                  Closes <input value={window.closesAt} required
                    onChange={(event) => update(window.id, { closesAt: event.target.value })} />
                </label>
                <button
                  type="button"
                  aria-label={`Remove window ${index + 1}`}
                  onClick={() => setDraft((current) => current.filter((item) => item.id !== window.id))}
                >
                  Remove
                </button>
              </div>
            ))}
            <div className={styles.controls}>
              <button type="button" onClick={() => {
                const id = nextId.current++;
                setDraft((current) => [...current, { id, weekday: 1, opensAt: "06:00", closesAt: "18:00" }]);
              }}>Add window</button>
              <button type="submit">Save operating hours</button>
              {hours.windows !== null && (
                <button
                  type="button"
                  onClick={() => void save("/operating-hours/retire", { method: "POST" }, "Retired operating hours.")}
                >
                  Retire operating hours
                </button>
              )}
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}

function AuditLog({ configuration }: { configuration: Configuration }) {
  return (
    <section id="audit-log" className={styles.section}>
      <h2>Audit log</h2>
      {configuration.audit.length === 0 && <p>No configuration changes yet.</p>}
      {configuration.audit.map((entry) => {
        const runway = configuration.runways.find((item) => item.id === entry.resourceId);
        const resource = runway ? `runway ${runway.designator}` : entry.resourceType.replaceAll("_", " ");
        return (
          <details className={styles.audit} key={entry.id}>
            <summary>
              {auditActions[entry.action]} {resource} · {entry.actorName} ·{" "}
              <LocalTime value={entry.occurredAt} timezone={configuration.hours.timezone} />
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

function LocalTime({ value, timezone }: { value: string; timezone: string }) {
  const format = new Intl.DateTimeFormat(undefined, { timeZone: timezone, dateStyle: "medium", timeStyle: "medium" });
  return <time dateTime={value} title={value}>{format.format(new Date(value))}</time>;
}
