"use client";

import { type FormEvent, type ReactNode, useId, useState } from "react";
import { Button } from "./button";
import styles from "./filter-bar.module.css";

export type FilterBarProps = {
  /** Names the search landmark: `Filter Invoices`. */
  label: string;
  /** The filter fields: date range, Operator, runway, status. */
  children: ReactNode;
  /** Gets the form's data. Put the filters in the URL so a link reproduces the view. */
  onApply: (data: FormData) => void;
  onClear: () => void;
  /** How many filters are on; the phone toggle says so. */
  activeCount?: number;
};

/** A row of filters over a table. Under 40rem it folds behind a toggle. */
export function FilterBar({ label, children, onApply, onClear, activeCount = 0 }: FilterBarProps) {
  const [open, setOpen] = useState(false);
  const fieldsId = useId();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onApply(new FormData(event.currentTarget));
  }

  return (
    <form role="search" aria-label={label} className={styles.bar} data-open={open} onSubmit={submit}>
      <Button className={styles.toggle} size="small" aria-expanded={open} aria-controls={fieldsId} onClick={() => setOpen((value) => !value)}>
        {activeCount > 0 ? `Filters (${activeCount} on)` : "Filters"}
      </Button>
      <div id={fieldsId} className={styles.fields}>{children}</div>
      <div className={styles.actions}>
        <Button type="submit" size="small">Apply filters</Button>
        <Button size="small" variant="quiet" onClick={onClear}>Clear filters</Button>
      </div>
    </form>
  );
}
