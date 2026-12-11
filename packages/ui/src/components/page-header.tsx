import type { ReactNode } from "react";
import styles from "./page-header.module.css";

export type PageHeaderProps = {
  /** The screen's one h1, in the glossary's words: `Arrivals`, `Tariff versions`. */
  title: string;
  description?: ReactNode;
  /** Context such as the Airport and its time zone. */
  meta?: ReactNode;
  breadcrumbs?: ReactNode;
  /** The screen's main action, and at most one or two quieter ones. */
  actions?: ReactNode;
  /** The title is the screen's h1. Lower it only where a header is shown inside another page, as in the catalogue. */
  level?: 1 | 2 | 3 | 4;
};

export function PageHeader({ title, description, meta, breadcrumbs, actions, level = 1 }: PageHeaderProps) {
  const Title = `h${level}` as const;
  return (
    <div className={styles.header}>
      {breadcrumbs}
      <div className={styles.row}>
        <div className={styles.titles}>
          <Title className={styles.title}>{title}</Title>
          {description && <p className={styles.description}>{description}</p>}
          {meta && <p className={styles.meta}>{meta}</p>}
        </div>
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
    </div>
  );
}
