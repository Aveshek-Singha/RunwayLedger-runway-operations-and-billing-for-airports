import type { ReactNode } from "react";
import { Button } from "./button";
import { cx } from "./cx";
import styles from "./states.module.css";

export type EmptyStateProps = {
  /** What is empty: `No open Arrivals`. */
  title: string;
  /** Why it matters or how it fills. */
  description?: ReactNode;
  /** The one action that fills it. */
  action?: ReactNode;
  className?: string;
};

export function EmptyState({ title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cx(styles.state, styles.empty, className)}>
      <p className={styles.title}>{title}</p>
      {description && <p className={styles.description}>{description}</p>}
      {action && <div className={styles.action}>{action}</div>}
    </div>
  );
}

export type ErrorStateProps = {
  /** What failed: `Could not load Invoices`. */
  title?: string;
  /** Why, in the API's words where it named the rule. */
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
};

export function ErrorState({ title = "Could not load this", message, onRetry, retryLabel = "Retry", className }: ErrorStateProps) {
  return (
    <div role="alert" className={cx(styles.state, styles.error, className)}>
      <p className={styles.title}>{title}</p>
      <p className={styles.description}>{message}</p>
      {onRetry && (
        <div className={styles.action}>
          <Button size="small" onClick={onRetry}>{retryLabel}</Button>
        </div>
      )}
    </div>
  );
}

const WIDTHS = ["92%", "64%", "78%", "48%", "85%", "70%"];

export type SkeletonProps = {
  /** Lines of placeholder in the shape of what is coming. */
  lines?: number;
  className?: string;
};

/** Grey bars where text will land. Hidden from assistive technology: pair it with a LoadingState or a busy region. */
export function Skeleton({ lines = 3, className }: SkeletonProps) {
  return (
    <div className={cx(styles.skeleton, className)} aria-hidden="true">
      {Array.from({ length: lines }, (_, index) => (
        <span key={index} className={styles.bar} style={{ inlineSize: WIDTHS[index % WIDTHS.length] }} />
      ))}
    </div>
  );
}

export type LoadingStateProps = {
  /** Read out once: `Loading Tariff versions…`. */
  label: string;
  lines?: number;
  className?: string;
};

export function LoadingState({ label, lines, className }: LoadingStateProps) {
  return (
    <div className={className}>
      <p role="status" className="visually-hidden">{label}</p>
      <Skeleton lines={lines} />
    </div>
  );
}
