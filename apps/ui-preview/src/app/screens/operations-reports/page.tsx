"use client";

import { type ReactNode, useState } from "react";
import { AirportTime, type Column, DataTable, EmptyState, Tabs } from "@runwayledger/ui";
import { activeAirport } from "@/mocks/airports";
import { type LoggedMovement, landingQueue, movementLog, takeoffQueue } from "@/mocks/movements";
import { Screen, Section } from "@/screens/kit";
import { ExportActions, matches, NO_FILTERS, ReportFilterBar, type ReportFilters } from "@/screens/report-kit";
import { usePreviewQuery, useRetry, useRows } from "@/screens/preview-state";

const tz = activeAirport.timezone;
const time = (iso: string) => <AirportTime value={iso} timeZone={tz} />;
const minutesBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 60000);
const hourOf = (iso: string) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(new Date(iso)));
const weekdayOf = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "long" }).format(new Date(iso));

type Awaiting = { id: string; flight: string; direction: string; state: string; requestedAt: string; operator: string };
type HoldingRow = { operator: string; arrivals: number; held: number; average: string };
type CountRow = { label: string; movements: number };

const awaitingColumns: Column<Awaiting>[] = [
  { key: "flight", header: "Flight", rowHeader: true, cell: (row) => row.flight },
  { key: "direction", header: "Awaiting", cell: (row) => row.direction },
  { key: "state", header: "State", cell: (row) => row.state },
  { key: "requested", header: "Requested", cell: (row) => time(row.requestedAt) },
  { key: "operator", header: "Operator", cell: (row) => row.operator },
];

const holdingColumns: Column<HoldingRow>[] = [
  { key: "operator", header: "Operator", rowHeader: true, cell: (row) => row.operator },
  { key: "arrivals", header: "Arrivals", numeric: true, cell: (row) => row.arrivals },
  { key: "held", header: "Held", numeric: true, cell: (row) => row.held },
  { key: "average", header: "Average holding", numeric: true, emphasis: true, cell: (row) => row.average },
];

const movementColumns: Column<LoggedMovement>[] = [
  { key: "flight", header: "Flight", rowHeader: true, cell: (row) => row.flightNumber },
  { key: "direction", header: "Movement", cell: (row) => (row.direction === "arrival" ? "Arrival" : "Departure") },
  { key: "at", header: "Landed or departed", cell: (row) => time(row.completedAt) },
  { key: "operator", header: "Operator", cell: (row) => row.operatorName },
  { key: "aircraft", header: "Aircraft", cell: (row) => row.registration },
  { key: "runway", header: "Runway", cell: (row) => row.runway },
];

const clearanceColumns: Column<LoggedMovement>[] = [
  { key: "flight", header: "Flight", rowHeader: true, cell: (row) => row.flightNumber },
  { key: "clearance", header: "Clearance", cell: (row) => (row.direction === "arrival" ? "Landing" : "Take-off") },
  { key: "requested", header: "Requested", cell: (row) => time(row.requestedAt) },
  { key: "cleared", header: "Cleared", cell: (row) => time(row.clearedAt) },
  { key: "wait", header: "Minutes to clearance", numeric: true, cell: (row) => minutesBetween(row.requestedAt, row.clearedAt) },
  { key: "reason", header: "Delay reason", cell: (row) => row.delayReason ?? "None" },
  { key: "by", header: "Cleared by", cell: (row) => row.clearedBy },
];

const countColumns = (header: string): Column<CountRow>[] => [
  { key: "label", header, rowHeader: true, cell: (row) => row.label },
  { key: "movements", header: "Movements", numeric: true, cell: (row) => row.movements },
];

function counts(rows: LoggedMovement[], key: (row: LoggedMovement) => string): CountRow[] {
  const tally = new Map<string, number>();
  for (const row of rows) tally.set(key(row), (tally.get(key(row)) ?? 0) + 1);
  return [...tally].map(([label, movements]) => ({ label, movements })).sort((a, b) => b.movements - a.movements || a.label.localeCompare(b.label));
}

function holdingByOperator(rows: LoggedMovement[]): HoldingRow[] {
  const arrivals = rows.filter((row) => row.direction === "arrival");
  const groups = new Map<string, LoggedMovement[]>();
  for (const row of arrivals) groups.set(row.operatorName, [...(groups.get(row.operatorName) ?? []), row]);
  const line = (operator: string, list: LoggedMovement[]): HoldingRow => ({
    operator,
    arrivals: list.length,
    held: list.filter((row) => row.delayMinutes > 0).length,
    average: `${(list.reduce((sum, row) => sum + row.delayMinutes, 0) / list.length).toFixed(1)} min`,
  });
  const lines = [...groups].map(([operator, list]) => line(operator, list));
  return arrivals.length ? [...lines, line("Every Operator", arrivals)] : [];
}

export default function OperationsReportsScreen() {
  const retry = useRetry();
  const [tab, setTab] = useState("awaiting");
  const [filters, setFilters] = usePreviewQuery(NO_FILTERS);
  const filtered = movementLog.filter((row) => matches(filters, { at: row.completedAt, operatorName: row.operatorName, runway: row.runway }));

  const awaiting: Awaiting[] = [
    ...landingQueue().map((arrival) => ({ id: arrival.id, flight: arrival.flightNumber, direction: "Landing clearance", state: arrival.latestEntry.state === "holding" ? "Holding" : "Landing requested", requestedAt: arrival.requestedAt, operator: arrival.operator.name })),
    ...takeoffQueue().map((departure) => ({ id: departure.id, flight: departure.flightNumber, direction: "Take-off clearance", state: departure.latestEntry.state === "waiting_at_stand" ? "Waiting at stand" : "Take-off requested", requestedAt: departure.requestedAt, operator: departure.operator.name })),
  ].filter((row) => matches({ ...filters, from: "", to: "" }, { at: row.requestedAt, operatorName: row.operator }));

  const awaitingRows = useRows(awaiting);
  const holdingRows = useRows(holdingByOperator(filtered));
  const movementRows = useRows(filtered);
  const hourRows = useRows(counts(filtered, (row) => `${String(hourOf(row.completedAt)).padStart(2, "0")}:00 to ${String(hourOf(row.completedAt) + 1).padStart(2, "0")}:00`));
  const weekdayRows = useRows(counts(filtered, (row) => weekdayOf(row.completedAt)));

  const report = (name: string, table: ReactNode, description: string) => (
    <Section title={name} description={description} actions={<ExportActions report={name} />}>
      {table}
    </Section>
  );

  return (
    <Screen
      title="Operations reports"
      description="Five reports on the active Airport's Movements. Days, hours and seasons are the Airport's local time. Management, ATC and Airport Admin can open them."
    >
      <ReportFilterBar label="Filter operations reports" withRunway filters={filters} onApply={setFilters} />
      <Tabs
        label="Operations reports"
        value={tab}
        onChange={setTab}
        tabs={[
          {
            id: "awaiting",
            label: "Awaiting clearance",
            content: report(
              "Aircraft awaiting clearance",
              <DataTable caption="Aircraft awaiting clearance" columns={awaitingColumns} state={awaitingRows} rowKey={(row) => row.id} empty={{ title: "No aircraft awaiting clearance" }} onRetry={retry} />,
              "Live: every aircraft waiting for landing or take-off clearance now. The date filters do not apply.",
            ),
          },
          {
            id: "holding",
            label: "Average holding",
            content: report(
              "Average holding before landing clearance",
              <DataTable caption="Average holding before landing clearance" columns={holdingColumns} state={holdingRows} rowKey={(row) => row.operator} empty={{ title: "No Arrivals in this period" }} onRetry={retry} />,
              "Minutes from the first holding reason to landing clearance, averaged over every Arrival in the period.",
            ),
          },
          {
            id: "movements",
            label: "Movements",
            content: report(
              "Aircraft movement report",
              <DataTable caption="Aircraft movement report" columns={movementColumns} state={movementRows} rowKey={(row) => row.id} empty={{ title: "No Movements in this period" }} onRetry={retry} />,
              "Arrivals and departures in the period.",
            ),
          },
          {
            id: "clearance",
            label: "Clearances",
            content: report(
              "Landing and take-off clearance report",
              <DataTable caption="Landing and take-off clearance report" columns={clearanceColumns} state={movementRows} rowKey={(row) => row.id} empty={{ title: "No clearances in this period" }} onRetry={retry} />,
              "ATC activity: each clearance, how long it took and why it waited.",
            ),
          },
          {
            id: "peak",
            label: "Peak traffic",
            content: (
              <Section title="Peak traffic analysis" description="The busiest hours, weekdays and seasons, counted from landings and departures." actions={<ExportActions report="Peak traffic analysis" />}>
                <DataTable caption="Busiest hours" showCaption columns={countColumns("Local hour")} state={hourRows} rowKey={(row) => row.label} empty={{ title: "No Movements in this period" }} onRetry={retry} />
                <DataTable caption="Busiest weekdays" showCaption columns={countColumns("Weekday")} state={weekdayRows} rowKey={(row) => row.label} empty={{ title: "No Movements in this period" }} onRetry={retry} />
                <EmptyState title="No season dates set" description="Movements are counted by season once the Airport's season dates are set." />
              </Section>
            ),
          },
        ]}
      />
    </Screen>
  );
}
