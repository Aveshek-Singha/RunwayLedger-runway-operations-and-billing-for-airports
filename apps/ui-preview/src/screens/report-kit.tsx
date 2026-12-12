"use client";

import { Button, FilterBar, SelectField, TextField } from "@runwayledger/ui";
import { Fragment, useState } from "react";
import { operators } from "@/mocks/registry";
import { runways } from "@/mocks/setup";
import { useNotSent } from "./preview-state";
import styles from "./screens.module.css";

export type ReportFilters = { from: string; to: string; operator: string; runway: string };
export const NO_FILTERS: ReportFilters = { from: "", to: "", operator: "", runway: "" };

/** Days are the Airport's local days: a UTC instant moves to Asia/Dhaka before its date is read. */
export function localDay(iso: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

export function matches(filters: ReportFilters, row: { at: string; operatorName: string; runway?: string }) {
  const operator = operators.find((item) => item.id === filters.operator);
  const runway = runways.find((item) => item.id === filters.runway);
  const day = localDay(row.at);
  return (
    (!filters.from || day >= filters.from) &&
    (!filters.to || day <= filters.to) &&
    (!operator || row.operatorName === operator.name) &&
    (!runway || row.runway === undefined || row.runway === runway.designator)
  );
}

export function ReportFilterBar({ label, withRunway, filters, onApply }: { label: string; withRunway?: boolean; filters: ReportFilters; onApply: (filters: ReportFilters) => void }) {
  const [reset, setReset] = useState(0);
  return (
    <FilterBar
      label={label}
      activeCount={Object.values(filters).filter(Boolean).length}
      onApply={(data) =>
        onApply({ from: String(data.get("from") ?? ""), to: String(data.get("to") ?? ""), operator: String(data.get("operator") ?? ""), runway: String(data.get("runway") ?? "") })
      }
      onClear={() => {
        onApply(NO_FILTERS);
        setReset((count) => count + 1);
      }}
    >
      <Fragment key={JSON.stringify([reset, filters])}>
        <TextField label="From" name="from" type="date" defaultValue={filters.from} hint="A local day at the Airport." />
        <TextField label="To" name="to" type="date" defaultValue={filters.to} />
        <SelectField label="Operator" name="operator" defaultValue={filters.operator} options={[{ value: "", label: "Every Operator" }, ...operators.map((operator) => ({ value: operator.id, label: operator.name }))]} />
        {withRunway && (
          <SelectField label="Runway" name="runway" defaultValue={filters.runway} options={[{ value: "", label: "Every runway" }, ...runways.filter((runway) => !runway.retiredAt).map((runway) => ({ value: runway.id, label: runway.designator }))]} />
        )}
      </Fragment>
    </FilterBar>
  );
}

/** Every report exports the rows its filters show. */
export function ExportActions({ report }: { report: string }) {
  const notSent = useNotSent();
  return (
    <span className={styles.inline} role="group" aria-label={`Export ${report}`}>
      {(["CSV", "Excel", "PDF"] as const).map((format) => (
        <Button key={format} size="small" onClick={() => notSent(`Export ${report} as ${format}`)}>
          {format}
        </Button>
      ))}
    </span>
  );
}
