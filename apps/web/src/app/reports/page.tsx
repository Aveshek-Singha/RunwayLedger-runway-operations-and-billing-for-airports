"use client";

import { type FormEvent, useEffect, useState } from "react";
import {
  OPERATIONS_REPORT_ROLES, operationsReportKind, REVENUE_REPORT_ROLES, revenueReportKind, reportQuerySchema,
  type AirportReport, type OperationsReportKind, type RevenueReportKind, type ReportOptions, type ReportTable,
} from "@runwayledger/contracts";
import { Button, type Column, DataTable, ErrorState, LoadingState, SelectField, TextField } from "@runwayledger/ui";
import { api, issueMessages } from "@/lib/api";
import { apiUrl } from "@/lib/api-status";
import { authClient } from "@/lib/auth-client";
import { Screen, Section } from "../screen";
import screenStyles from "../screen.module.css";
import styles from "./reports.module.css";

type ReportKind = OperationsReportKind | RevenueReportKind;

const reportLabels: Record<ReportKind, string> = {
  "live-queue": "Live clearance queue",
  holding: "Average holding before landing clearance",
  movements: "Aircraft Movement report",
  clearances: "Landing and take-off clearances",
  "peak-traffic": "Peak traffic analysis",
  "aircraft-billing": "Aircraft billing",
  "daily-revenue": "Daily revenue",
  "date-range-revenue": "Date-range revenue",
  "operator-revenue": "Operator revenue",
};

export default function ReportsPage() {
  const session = authClient.useSession();
  const airport = authClient.useActiveOrganization();
  const role = authClient.useActiveMemberRole();
  const showOperations = OPERATIONS_REPORT_ROLES.some((allowed) => allowed === role.data?.role);
  const showRevenue = REVENUE_REPORT_ROLES.some((allowed) => allowed === role.data?.role);

  return <Screen title={showOperations && showRevenue ? "Reports" : showRevenue ? "Revenue reports" : "Operations reports"}>
    {session.isPending || airport.isPending || role.isPending ? <LoadingState label="Loading Airport access…" />
      : session.data && airport.data && (showOperations || showRevenue)
        ? <ReportFilters key={`${airport.data.id}:${role.data?.role}`} path={`/airports/${airport.data.id}/reports`}
          showOperations={showOperations} showRevenue={showRevenue} />
        : <p>Sign in as Management, Finance, ATC, or Airport Admin for the active Airport to view reports.</p>}
  </Screen>;
}

function ReportFilters({ path, showOperations, showRevenue }: { path: string; showOperations: boolean; showRevenue: boolean }) {
  const initial = showOperations ? "live-queue" : "daily-revenue";
  const [kind, setKind] = useState<ReportKind>(initial);
  const [applied, setApplied] = useState<{ kind: ReportKind; query: string; run: number }>({ kind: initial, query: "", run: 0 });
  const [options, setOptions] = useState<ReportOptions>();
  const [optionError, setOptionError] = useState("");
  const [optionAttempt, setOptionAttempt] = useState(0);
  const [formError, setFormError] = useState("");
  const revenuePath = `${path}/revenue`;
  const optionsPath = showOperations ? path : revenuePath;
  const daily = kind === "daily-revenue";

  useEffect(() => {
    let active = true;
    api<ReportOptions>(`${optionsPath}/options`).then((result) => {
      if (!active) return;
      if (result.ok) setOptions(result.data);
      else setOptionError(result.message);
    }).catch(() => { if (active) setOptionError("Could not load report filter options."); });
    return () => { active = false; };
  }, [optionAttempt, optionsPath]);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? "") || undefined;
    const filters = reportQuerySchema.safeParse({
      from: value("from"), to: daily ? undefined : value("to"), operatorId: value("operatorId"),
      runwayId: kind === "live-queue" ? undefined : value("runwayId"),
    });
    if (!filters.success) {
      setFormError(issueMessages(filters.error.issues));
      return;
    }
    const query = new URLSearchParams();
    for (const [name, input] of Object.entries(filters.data)) if (input) query.set(name, input);
    setFormError("");
    setApplied(({ run }) => ({ kind, query: query.toString(), run: run + 1 }));
  }

  const groups = [
    { label: "Operations", visible: showOperations, kinds: operationsReportKind.options },
    { label: "Revenue", visible: showRevenue, kinds: revenueReportKind.options },
  ].filter(({ visible }) => visible);
  const reportPath = revenueReportKind.safeParse(applied.kind).success ? revenuePath : path;

  return <>
    <Section title="Filter reports">
      <form onSubmit={apply} className={screenStyles.form} aria-label="Filter reports">
        <div className={screenStyles.fields}>
          <label className={styles.reportPicker}>Report
            <select value={kind} onChange={(event) => {
              const selected = groups.flatMap(({ kinds }): ReportKind[] => kinds).find((option) => option === event.currentTarget.value);
              if (selected) setKind(selected);
            }}>
              {groups.map(({ label, kinds }) => <optgroup key={label} label={label}>
                {kinds.map((option) => <option key={option} value={option}>{reportLabels[option]}</option>)}
              </optgroup>)}
            </select>
          </label>
          <TextField label={daily ? "Airport date" : "From Airport date"} name="from" type="date" />
          {!daily && <TextField label="To Airport date" name="to" type="date" />}
          <SelectField label="Operator" name="operatorId" disabled={!options} options={[
            { value: "", label: "All Operators" },
            ...(options?.operators ?? []).map(({ id, name }) => ({ value: id, label: name })),
          ]} />
          <SelectField label="Runway" name="runwayId" disabled={!options || kind === "live-queue"} options={[
            { value: "", label: "All runways" },
            ...(options?.runways ?? []).map(({ id, designator }) => ({ value: id, label: designator })),
          ]} />
        </div>
        {kind === "live-queue" && <p>The live queue uses the request date. Waiting Movements have no assigned runway.</p>}
        {daily && <p>Leave the date blank to report on today at the Airport.</p>}
        {kind === "aircraft-billing" && <p>Dates filter Invoice, Credit Note and payment activity at the Airport.</p>}
        {formError && <ErrorState title="Report not run" message={formError} />}
        <div><Button type="submit" variant="primary">Run report</Button></div>
      </form>
      {optionError && <ErrorState title="Could not load filter options" message={optionError} onRetry={() => {
        setOptionError("");
        setOptionAttempt((attempt) => attempt + 1);
      }} />}
      {!options && !optionError && <LoadingState label="Loading report filter options…" lines={1} />}
    </Section>
    <ReportResults key={applied.run} path={`${reportPath}/${applied.kind}`}
      query={applied.query} live={applied.kind === "live-queue"} />
  </>;
}

function ReportResults({ path, query, live }: { path: string; query: string; live: boolean }) {
  const [report, setReport] = useState<AirportReport>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function refresh() {
      try {
        const result = await api<AirportReport>(`${path}?${query}`);
        if (!active) return;
        if (!result.ok) throw new Error(result.message);
        setReport(result.data);
        setError("");
      } catch (problem) {
        if (active) setError(problem instanceof Error ? problem.message : "Could not load the report.");
      } finally {
        if (live && active) timer = setTimeout(() => void refresh(), 10_000);
      }
    }
    void refresh();
    return () => { active = false; clearTimeout(timer); };
  }, [attempt, live, path, query]);

  if (error) return <ErrorState title="Could not load the report" message={error} onRetry={() => {
    setError("");
    setReport(undefined);
    setAttempt((value) => value + 1);
  }} />;
  if (!report) return <LoadingState label="Loading report…" />;

  const formats = { csv: "CSV", xlsx: "Excel", pdf: "PDF" };
  return (
    <Section title={report.title} description={`Airport time: ${report.timezone}${live ? ". Refreshes every 10 seconds." : ""}`}
      actions={<ul className={styles.exports} aria-label="Report downloads">
        {Object.entries(formats).map(([format, label]) => {
          const params = new URLSearchParams(query);
          params.set("format", format);
          return <li key={format}><a href={apiUrl(`${path}?${params}`)}>Download {label}</a></li>;
        })}
      </ul>}>
      {report.tables.map((table) => <ResultTable key={table.title} table={table} showCaption={table.title !== report.title} />)}
    </Section>
  );
}

function ResultTable({ table, showCaption }: { table: ReportTable; showCaption: boolean }) {
  const rows = table.rows.map((values, index) => ({ values, index }));
  const columns: Column<(typeof rows)[number]>[] = table.columns.map((header, index) => ({
    key: String(index),
    header,
    rowHeader: index === 0,
    numeric: table.rows.some((row) => typeof row[index] === "number"),
    cell: ({ values }) => <span className={screenStyles.wrap}>{values[index] ?? "—"}</span>,
  }));

  return <DataTable caption={table.title} showCaption={showCaption} columns={columns} rowKey={({ index }) => String(index)}
    state={{ status: "ready", rows }} empty={{ title: "No results match these filters." }} />;
}
