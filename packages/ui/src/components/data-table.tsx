"use client";

import type { ReactNode } from "react";
import { cx } from "./cx";
import styles from "./data-table.module.css";
import { EmptyState, type EmptyStateProps, ErrorState } from "./states";

export type SortDirection = "ascending" | "descending";
export type SortState = { key: string; direction: SortDirection } | null;

/** Every region that loads data is in one of these. */
export type DataState<Row> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; rows: Row[] };

export type Column<Row> = {
  key: string;
  /** Sentence case, short enough never to wrap. */
  header: string;
  cell: (row: Row) => ReactNode;
  /** The cell that names the row (flight number, Invoice number). One per table. */
  rowHeader?: boolean;
  /** Counts and amounts: end-aligned tabular figures. */
  numeric?: boolean;
  /** The figure the row is about. Amber on the board. */
  emphasis?: boolean;
  sortable?: boolean;
};

export type DataTableProps<Row> = {
  /** Names the table for assistive technology, and on screen when `showCaption` is set. */
  caption: string;
  showCaption?: boolean;
  columns: Column<Row>[];
  state: DataState<Row>;
  rowKey: (row: Row) => string;
  /** Keep the sort in the URL; the caller sorts the rows. */
  sort?: SortState;
  onSortChange?: (sort: SortState) => void;
  rowActions?: (row: Row) => ReactNode;
  empty?: EmptyStateProps;
  errorTitle?: string;
  onRetry?: () => void;
  /** `board` sets the table on the ink band, the live movement board's signage. */
  variant?: "default" | "board";
  /** The row that just changed: it carries one cobalt marker that blinks once. */
  highlightKey?: string;
  /** Pagination or a count, under the table. */
  footer?: ReactNode;
  skeletonRows?: number;
  className?: string;
};

function nextSort(current: SortState | undefined, key: string): SortState {
  if (current?.key === key && current.direction === "ascending") return { key, direction: "descending" };
  return { key, direction: "ascending" };
}

export function DataTable<Row>({
  caption,
  showCaption = false,
  columns,
  state,
  rowKey,
  sort,
  onSortChange,
  rowActions,
  empty,
  errorTitle,
  onRetry,
  variant = "default",
  highlightKey,
  footer,
  skeletonRows = 5,
  className,
}: DataTableProps<Row>) {
  const span = columns.length + (rowActions ? 1 : 0);
  const loading = state.status === "loading";

  function body() {
    if (state.status === "loading") {
      return Array.from({ length: skeletonRows }, (_, index) => (
        <tr key={index} role="row" aria-hidden="true">
          {columns.map((column) => (
            <td key={column.key} role="cell" className={cx(styles.td, column.numeric && styles.numeric)}>
              <span className={styles.skeletonBar} />
            </td>
          ))}
          {rowActions && <td role="cell" className={styles.td} />}
        </tr>
      ));
    }
    if (state.status === "error") {
      return (
        <tr role="row">
          <td role="cell" colSpan={span} className={cx(styles.td, styles.stateCell)}>
            <ErrorState title={errorTitle ?? `Could not load ${caption}`} message={state.message} onRetry={onRetry} />
          </td>
        </tr>
      );
    }
    if (state.rows.length === 0) {
      return (
        <tr role="row">
          <td role="cell" colSpan={span} className={cx(styles.td, styles.stateCell)}>
            <EmptyState title={`No ${caption}`} {...empty} />
          </td>
        </tr>
      );
    }
    return state.rows.map((row) => {
      const key = rowKey(row);
      const changed = key === highlightKey;
      return (
        <tr key={key} role="row" data-changed={changed || undefined}>
          {columns.map((column) => {
            const className = cx(
              column.rowHeader ? cx(styles.rowHeader, styles.pinStart) : styles.td,
              column.numeric && styles.numeric,
              column.emphasis && styles.emphasis,
            );
            if (column.rowHeader) {
              return (
                <th key={column.key} scope="row" role="rowheader" className={className}>
                  {changed && (
                    <>
                      <span className={styles.marker} aria-hidden="true" />
                      <span className="visually-hidden">Just updated: </span>
                    </>
                  )}
                  {column.cell(row)}
                </th>
              );
            }
            return (
              <td key={column.key} role="cell" data-label={column.header} className={className}>
                {column.cell(row)}
              </td>
            );
          })}
          {rowActions && (
            <td role="cell" className={cx(styles.td, styles.actionsCell, styles.pinEnd)}>
              <div className={styles.actions}>{rowActions(row)}</div>
            </td>
          )}
        </tr>
      );
    });
  }

  return (
    <div className={cx(styles.wrap, variant === "board" && styles.board, className)}>
      {loading && <p role="status" className="visually-hidden">Loading {caption}…</p>}
      <div className={styles.scroller}>
        <table role="table" className={styles.table} aria-busy={loading || undefined}>
          <caption className={showCaption ? styles.caption : "visually-hidden"}>{caption}</caption>
          <thead role="rowgroup" data-has-sort={Boolean(onSortChange && columns.some((column) => column.sortable))}>
            <tr role="row">
              {columns.map((column) => {
                const direction = sort?.key === column.key ? sort.direction : undefined;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    role="columnheader"
                    aria-sort={column.sortable ? (direction ?? "none") : undefined}
                    data-sort-control={Boolean(column.sortable && onSortChange)}
                    className={cx(styles.th, column.numeric && styles.numeric, column.rowHeader && styles.pinStart)}
                  >
                    {column.sortable && onSortChange ? (
                      <button type="button" className={styles.sort} onClick={() => onSortChange(nextSort(sort, column.key))}>
                        {column.header}
                        <span className={styles.arrow} data-direction={direction} aria-hidden="true" />
                      </button>
                    ) : (
                      column.header
                    )}
                  </th>
                );
              })}
              {rowActions && (
                <th scope="col" role="columnheader" className={cx(styles.th, styles.actionsHead, styles.pinEnd)}>
                  Actions
                </th>
              )}
            </tr>
          </thead>
          <tbody role="rowgroup">{body()}</tbody>
        </table>
      </div>
      {footer}
    </div>
  );
}
