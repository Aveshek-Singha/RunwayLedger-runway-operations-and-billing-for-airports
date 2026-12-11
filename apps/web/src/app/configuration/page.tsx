"use client";

import { Button, type Column, DataTable, EmptyState, ErrorState, LoadingState, SelectField, TextField, useToast } from "@runwayledger/ui";
import { DestructiveAction } from "../destructive-action";
import { Screen, Section } from "../screen";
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
import styles from "../screen.module.css";

const statusLabels: Record<RunwayStatus, string> = { open: "Open", closed: "Closed", maintenance: "Maintenance" };
const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const auditActions: Record<AuditEntry["action"], string> = {
  create: "Created",
  change: "Changed",
  retire: "Retired",
};

type Configuration = { runways: Runway[]; hours: OperatingHours; audit: AuditEntry[] };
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
    <Screen title="Runways and operating hours">
      {loading ? (
        <LoadingState label="Loading Airport access…" />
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
    </Screen>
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
  const [loadError, setLoadError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const toast = useToast();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadConfiguration(path, canEdit)
      .then((data) => {
        if (!cancelled) setConfiguration(data);
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "Could not load configuration.";
        if (!cancelled) setLoadError(message);
      });
    return () => {
      cancelled = true;
    };
  }, [path, canEdit, attempt]);

  const save: Save = async (route, init, message) => {
    setPending(true);
    try {
      const result = await api(`${path}${route}`, init);
      if (!result.ok) {
        toast.show({ tone: "error", title: result.message });
        return false;
      }
      try {
        setConfiguration(await loadConfiguration(path, canEdit));
        toast.show({ title: message });
      } catch {
        toast.show({ title: `${message} Refresh the page to reload the configuration.`, tone: "error" });
      }
      return true;
    } catch {
      toast.show({ title: "Could not save the change. Try again.", tone: "error" });
      return false;
    } finally {
      setPending(false);
    }
  };
  const showError = (message: string) => toast.show({ tone: "error", title: message });

  return (
    <>
      <p>{airportName}</p>
      {loadError ? (
        <ErrorState title="Could not load configuration" message={loadError} onRetry={() => {
          setLoadError(undefined);
          setAttempt((value) => value + 1);
        }} />
      ) : !configuration && <LoadingState label="Loading configuration…" />}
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

  const columns: Column<Runway>[] = [
    { key: "designator", header: "Designator", rowHeader: true, cell: (runway) => runway.designator },
    { key: "status", header: "Status", cell: (runway) => statusLabels[runway.status] },
    {
      key: "history",
      header: "Status history",
      cell: (runway) => (
        <RunwayHistory key={`${runway.statusChangedAt}:${runway.status}`} runway={runway} path={path} timezone={timezone} />
      ),
    },
  ];

  return (
    <Section title="Runways">
      <DataTable
        caption="Runways"
        columns={columns}
        rowKey={(runway) => runway.id}
        state={{ status: "ready", rows: active }}
        empty={{ title: "No active runways.", description: canEdit ? "Add a runway below." : "An Airport Admin can add a runway." }}
        rowActions={canEdit ? (runway) => (
          <div className={styles.actionGroup}>
            <form className={styles.actionGroup} onSubmit={(event) => void changeStatus(event, runway)}>
              <SelectField
                label={`Status for ${runway.designator}`}
                aria-label={`Status for ${runway.designator}`}
                key={runway.status}
                name="status"
                defaultValue={runway.status}
                disabled={pending}
                options={statusOptions}
              />
              <Button size="small" type="submit" disabled={pending} aria-label={`Save status for ${runway.designator}`}>
                Save status
              </Button>
            </form>
            <DestructiveAction
              size="small"
              disabled={pending}
              aria-label={`Retire runway ${runway.designator}`}
              title={`Retire runway ${runway.designator}?`}
              confirmLabel="Retire runway"
              description="The runway will be unavailable for new clearances. Its history is kept."
              onClick={() => void save(
                `/runways/${runway.id}/retire`,
                { method: "POST" },
                `Retired runway ${runway.designator}.`,
              )}
            >
              Retire
            </DestructiveAction>
          </div>
        ) : undefined}
      />
      {retired.length > 0 && (
        <details>
          <summary className={styles.disclosure}>Retired runways</summary>
          <DataTable
            caption="Retired runways"
            columns={[
              ...columns,
              {
                key: "retired",
                header: "Retired",
                cell: (runway) => runway.retiredAt && <LocalTime value={runway.retiredAt} timezone={timezone} />,
              },
            ]}
            rowKey={(runway) => runway.id}
            state={{ status: "ready", rows: retired }}
          />
        </details>
      )}
      {canEdit && (
        <form className={styles.form} onSubmit={(event) => void create(event)}>
          <h3>Add a runway</h3>
          <fieldset className={styles.fields} disabled={pending}>
            <TextField label="Designator" name="designator" placeholder="09L/27R" maxLength={16} required />
            <SelectField label="Initial status" name="status" defaultValue="open" options={statusOptions} />
          </fieldset>
          <div><Button type="submit" disabled={pending}>Add runway</Button></div>
        </form>
      )}
    </Section>
  );
}

const statusOptions = RUNWAY_STATUSES.map((status) => ({ value: status, label: statusLabels[status] }));

function RunwayHistory({ runway, path, timezone }: { runway: Runway; path: string; timezone: string }) {
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<RunwayStatusChange[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    setOpen(!open);
    if (open || history) return;
    await load();
  }

  async function load() {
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
    <div className={styles.stack}>
      <Button size="small"
        type="button"
        aria-expanded={open}
        aria-label={`Status history for ${runway.designator}`}
        onClick={() => void toggle()}
      >
        {open ? "Hide status history" : "Status history"}
      </Button>
      {open && (
        error ? <ErrorState title="Could not load status history" message={error} onRetry={load} /> : history ? (
          <DataTable
            caption="Status history"
            columns={[
              { key: "status", header: "Status", rowHeader: true, cell: (change) => statusLabels[change.status] },
              { key: "time", header: "Time", cell: (change) => <LocalTime value={change.changedAt} timezone={timezone} /> },
            ]}
            state={{ status: "ready", rows: history }}
            rowKey={(change) => `${change.changedAt}:${change.status}`}
            empty={{ title: "No status changes", description: "Status changes appear when a new status is saved." }}
          />
        ) : <LoadingState label="Loading status history…" />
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
    <Section title="Operating hours" description={`Airport local time (${hours.timezone})`}>
      <DataTable
        caption="Operating hours"
        columns={[
          { key: "day", header: "Day", rowHeader: true, cell: (window: OperatingWindow) => weekdays[window.weekday - 1] },
          { key: "opens", header: "Opens", cell: (window) => window.opensAt },
          { key: "closes", header: "Closes", cell: (window) => window.closesAt },
        ]}
        state={{ status: "ready", rows: hours.windows ?? [] }}
        rowKey={(window) => `${window.weekday}:${window.opensAt}`}
        empty={{
          title: hours.windows === null ? "No active schedule." : "Closed every day.",
          description: canEdit ? "Add a window below to set operating hours." : "An Airport Admin can set operating hours.",
        }}
      />
      {canEdit && (
        <form className={styles.form} onSubmit={(event) => void submit(event)}>
          <h3>Set operating hours</h3>
          <p>Use 24:00 for midnight. Split overnight hours at midnight. An empty schedule closes every day.</p>
          <fieldset className={styles.fieldset} disabled={pending}>
            {draft.map((window, index) => (
              <div className={styles.fields} key={window.id}>
                <SelectField
                  label={`Day for window ${index + 1}`}
                  aria-label={`Day for window ${index + 1}`}
                  value={String(window.weekday)}
                  onChange={(event) => update(window.id, { weekday: Number(event.target.value) })}
                  options={weekdays.map((day, index) => ({ value: String(index + 1), label: day }))}
                />
                <TextField label="Opens" value={window.opensAt} required
                  onChange={(event) => update(window.id, { opensAt: event.target.value })} />
                <TextField label="Closes" value={window.closesAt} required
                  onChange={(event) => update(window.id, { closesAt: event.target.value })} />
                <div><Button
                  type="button"
                  aria-label={`Remove window ${index + 1}`}
                  onClick={() => setDraft((current) => current.filter((item) => item.id !== window.id))}
                >
                  Remove
                </Button></div>
              </div>
            ))}
            <div className={styles.actions}>
              <Button type="button" onClick={() => {
                const id = nextId.current++;
                setDraft((current) => [...current, { id, weekday: 1, opensAt: "06:00", closesAt: "18:00" }]);
              }}>Add window</Button>
              <Button type="submit" variant="primary">Save operating hours</Button>
              {hours.windows !== null && (
                <DestructiveAction
                  title="Retire operating hours?"
                  confirmLabel="Retire operating hours"
                  description="This clears the Airport’s active operating hours and keeps their history."
                  disabled={pending}
                  onClick={() => void save("/operating-hours/retire", { method: "POST" }, "Retired operating hours.")}
                >
                  Retire operating hours
                </DestructiveAction>
              )}
            </div>
          </fieldset>
        </form>
      )}
    </Section>
  );
}

function AuditLog({ configuration }: { configuration: Configuration }) {
  const columns: Column<AuditEntry>[] = [
    { key: "action", header: "Change", rowHeader: true, cell: (entry) => {
      const runway = configuration.runways.find((item) => item.id === entry.resourceId);
      const resource = runway ? `runway ${runway.designator}` : entry.resourceType.replaceAll("_", " ");
      return `${auditActions[entry.action]} ${resource}`;
    } },
    { key: "actor", header: "Changed by", cell: (entry) => <span className={styles.wrap}>{entry.actorName}</span> },
    { key: "time", header: "Time", cell: (entry) => <LocalTime value={entry.occurredAt} timezone={configuration.hours.timezone} /> },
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
    <Section title="Audit log" id="audit-log">
      <DataTable
        caption="Audit log"
        columns={columns}
        rowKey={(entry) => entry.id}
        state={{ status: "ready", rows: configuration.audit }}
        empty={{ title: "No configuration changes yet.", description: "Saved configuration changes appear here." }}
      />
    </Section>
  );
}

function LocalTime({ value, timezone }: { value: string; timezone: string }) {
  const format = new Intl.DateTimeFormat(undefined, { timeZone: timezone, dateStyle: "medium", timeStyle: "medium" });
  return <time dateTime={value} title={value}>{format.format(new Date(value))}</time>;
}
