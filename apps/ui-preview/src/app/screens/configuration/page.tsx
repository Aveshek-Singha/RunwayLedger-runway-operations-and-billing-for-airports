"use client";

import { useState } from "react";
import { type AuditEntry, createRunwaySchema, type OperatingWindow, RUNWAY_STATUSES, type Runway, type RunwayStatus } from "@runwayledger/contracts";
import { AirportTime, Button, type Column, ConfirmDialog, DataTable, SelectField, TextField } from "@runwayledger/ui";
import { activeAirport } from "@/mocks/airports";
import { configurationAudit, operatingHours, runwayHistory, runways } from "@/mocks/setup";
import { FormPanel, Screen, Section } from "@/screens/kit";
import { useNotSent, useRetry, useRows } from "@/screens/preview-state";
import styles from "@/screens/screens.module.css";

const tz = activeAirport.timezone;
const STATUS_LABELS: Record<RunwayStatus, string> = { open: "Open", closed: "Closed", maintenance: "Maintenance" };
const STATUS_OPTIONS = RUNWAY_STATUSES.map((status) => ({ value: status, label: STATUS_LABELS[status] }));
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const AUDIT_ACTIONS: Record<AuditEntry["action"], string> = { create: "Created", change: "Changed", retire: "Retired" };

const active = runways.filter((runway) => !runway.retiredAt);
const retired = runways.filter((runway) => runway.retiredAt);

const runwayColumns: Column<Runway>[] = [
  { key: "designator", header: "Runway", rowHeader: true, cell: (runway) => runway.designator },
  { key: "status", header: "Status", cell: (runway) => STATUS_LABELS[runway.status] },
  { key: "since", header: "Since", cell: (runway) => <AirportTime value={runway.statusChangedAt} timeZone={tz} /> },
];

const windowColumns: Column<OperatingWindow>[] = [
  { key: "day", header: "Day", rowHeader: true, cell: (window) => WEEKDAYS[window.weekday - 1] },
  { key: "opens", header: "Opens", cell: (window) => window.opensAt },
  { key: "closes", header: "Closes", cell: (window) => window.closesAt },
];

const describe = (value: unknown) =>
  value === null ? "No prior record" : Object.entries(value as Record<string, unknown>).map(([key, item]) => `${key}: ${String(item)}`).join(", ");

const auditColumns: Column<AuditEntry>[] = [
  { key: "when", header: "When", cell: (entry) => <AirportTime value={entry.occurredAt} timeZone={tz} /> },
  {
    key: "change",
    header: "Change",
    rowHeader: true,
    cell: (entry) => `${AUDIT_ACTIONS[entry.action]} ${runways.find((runway) => runway.id === entry.resourceId) ? `runway ${runways.find((runway) => runway.id === entry.resourceId)!.designator}` : entry.resourceType.replaceAll("_", " ")}`,
  },
  { key: "by", header: "By", cell: (entry) => entry.actorName },
  { key: "before", header: "Before", cell: (entry) => describe(entry.before) },
  { key: "after", header: "After", cell: (entry) => describe(entry.after) },
];

type Draft = OperatingWindow & { id: number };

export default function ConfigurationScreen() {
  const retry = useRetry();
  const notSent = useNotSent();
  const runwayRows = useRows(active);
  const windowRows = useRows(operatingHours.windows ?? []);
  const auditRows = useRows(configurationAudit);
  const [changing, setChanging] = useState<Runway | null>(null);
  const [status, setStatus] = useState("");
  const [retiring, setRetiring] = useState<Runway | null>(null);
  const [history, setHistory] = useState<Runway | null>(null);
  const [designatorError, setDesignatorError] = useState<string>();
  const [draft, setDraft] = useState<Draft[]>((operatingHours.windows ?? []).slice(0, 2).map((window, index) => ({ ...window, id: index })));
  const [retiringHours, setRetiringHours] = useState(false);

  const update = (id: number, change: Partial<OperatingWindow>) => setDraft((list) => list.map((item) => (item.id === id ? { ...item, ...change } : item)));

  return (
    <Screen
      title="Runways and operating hours"
      description="The runways ATC can clear Movements on and the hours the Airport is open, in its own time zone. The Airport Admin changes them; every role at the Airport can see them, and every change is in the audit log."
    >
      <Section title="Runways">
        <DataTable
          caption="Active runways"
          columns={runwayColumns}
          state={runwayRows}
          rowKey={(runway) => runway.id}
          rowActions={(runway) => (
            <span className={styles.inline}>
              <Button size="small" aria-label={`Change status for ${runway.designator}`} onClick={() => { setChanging(runway); setStatus(runway.status); }}>
                Change status
              </Button>
              <Button size="small" aria-label={`Status history for ${runway.designator}`} aria-pressed={history?.id === runway.id} onClick={() => setHistory(history?.id === runway.id ? null : runway)}>
                History
              </Button>
              <Button size="small" aria-label={`Retire runway ${runway.designator}`} onClick={() => setRetiring(runway)}>
                Retire
              </Button>
            </span>
          )}
          empty={{ title: "No active runways", description: "ATC cannot clear any Movement until a runway is added." }}
          onRetry={retry}
        />
        {history && (
          <div className={styles.stack} role="region" aria-label={`Status history for ${history.designator}`}>
            <h3 className={styles.formTitle}>Status history for {history.designator}</h3>
            <ol className={styles.list}>
              {(runwayHistory[history.id] ?? [{ status: history.status, changedAt: history.statusChangedAt }]).map((change) => (
                <li key={change.changedAt}>
                  {STATUS_LABELS[change.status]} from <AirportTime value={change.changedAt} timeZone={tz} />
                </li>
              ))}
            </ol>
          </div>
        )}
        {retired.length > 0 && (
          <details>
            <summary>Retired runways ({retired.length})</summary>
            <ul className={styles.list}>
              {retired.map((runway) => (
                <li key={runway.id}>
                  {runway.designator}, retired <AirportTime value={runway.retiredAt!} timeZone={tz} />
                </li>
              ))}
            </ul>
          </details>
        )}
        <FormPanel
          title="Add a runway"
          onSubmit={(data) => {
            const parsed = createRunwaySchema.safeParse({ designator: data.get("designator"), status: data.get("status") });
            setDesignatorError(parsed.success ? undefined : parsed.error.issues[0]?.message);
            if (parsed.success) notSent("Add runway");
          }}
          actions={<Button type="submit">Add runway</Button>}
        >
          <TextField label="Designator" name="designator" maxLength={16} required error={designatorError} hint="Such as 09L/27R." />
          <SelectField label="Initial status" name="status" defaultValue="open" options={STATUS_OPTIONS} />
        </FormPanel>
      </Section>
      <Section title="Operating hours" description={`In ${tz}. Clearance outside these hours is refused.`}>
        <DataTable caption="Operating hours" columns={windowColumns} state={windowRows} rowKey={(window) => `${window.weekday}-${window.opensAt}`} empty={{ title: "Closed every day", description: "An empty schedule closes the Airport all week." }} onRetry={retry} />
        <form
          className={styles.form}
          aria-label="Set operating hours"
          onSubmit={(event) => {
            event.preventDefault();
            notSent("Save operating hours");
          }}
        >
          <h3 className={styles.formTitle}>Set operating hours</h3>
          <p className={styles.formDescription}>Use 24:00 for midnight. Split overnight hours at midnight. An empty schedule closes every day.</p>
          {draft.map((window, index) => (
            <div key={window.id} className={styles.fields}>
              <SelectField label={`Day for window ${index + 1}`} value={String(window.weekday)} onChange={(event) => update(window.id, { weekday: Number(event.target.value) })} options={WEEKDAYS.map((day, i) => ({ value: String(i + 1), label: day }))} />
              <TextField label="Opens" value={window.opensAt} onChange={(event) => update(window.id, { opensAt: event.target.value })} required />
              <TextField label="Closes" value={window.closesAt} onChange={(event) => update(window.id, { closesAt: event.target.value })} required />
              <div className={styles.formActions}>
                <Button size="small" variant="quiet" aria-label={`Remove window ${index + 1}`} onClick={() => setDraft((list) => list.filter((item) => item.id !== window.id))}>
                  Remove window
                </Button>
              </div>
            </div>
          ))}
          <div className={styles.formActions}>
            <Button type="submit" variant="primary">Save operating hours</Button>
            <Button onClick={() => setDraft((list) => [...list, { id: Math.max(0, ...list.map((item) => item.id)) + 1, weekday: 1, opensAt: "06:00", closesAt: "24:00" }])}>Add window</Button>
            <Button variant="quiet" onClick={() => setRetiringHours(true)}>Retire operating hours</Button>
          </div>
        </form>
      </Section>
      <Section title="Audit log" id="audit-log" description="Every change to runways, hours, stands, Operators, aircraft and Tariff versions, with who made it.">
        <DataTable caption="Airport audit log" columns={auditColumns} state={auditRows} rowKey={(entry) => entry.id} empty={{ title: "No configuration changes yet" }} onRetry={retry} />
      </Section>
      <ConfirmDialog
        open={changing !== null}
        title={changing ? `Change the status of runway ${changing.designator}?` : ""}
        confirmLabel="Save status"
        onCancel={() => setChanging(null)}
        onConfirm={() => {
          notSent("Save status");
          setChanging(null);
        }}
      >
        <p>A closed runway, or one under maintenance, cannot be chosen for clearance.</p>
        <SelectField label="Status" value={status} onChange={(event) => setStatus(event.target.value)} options={STATUS_OPTIONS} />
      </ConfirmDialog>
      <ConfirmDialog
        open={retiring !== null}
        title={retiring ? `Retire runway ${retiring.designator}?` : ""}
        confirmLabel="Retire runway"
        tone="danger"
        confirmText={retiring?.designator}
        onCancel={() => setRetiring(null)}
        onConfirm={() => {
          notSent("Retire runway");
          setRetiring(null);
        }}
      >
        <p>It leaves the active list and cannot be cleared on again. Its history stays.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={retiringHours}
        title="Retire the operating hours?"
        confirmLabel="Retire operating hours"
        tone="danger"
        onCancel={() => setRetiringHours(false)}
        onConfirm={() => {
          notSent("Retire operating hours");
          setRetiringHours(false);
        }}
      >
        <p>The Airport then has no active schedule until new hours are saved.</p>
      </ConfirmDialog>
    </Screen>
  );
}
