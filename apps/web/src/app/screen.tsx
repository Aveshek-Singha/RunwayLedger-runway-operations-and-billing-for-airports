import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@runwayledger/ui";
import styles from "./screen.module.css";

export function Screen({ title, description, meta, actions, children }: {
  title: string;
  description?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.screen}>
      <PageHeader
        title={title}
        description={description}
        meta={meta}
        actions={actions}
        breadcrumbs={<nav aria-label="Breadcrumb"><Link href="/">Home</Link></nav>}
      />
      {children}
    </div>
  );
}

export function Section({ title, description, actions, id, children }: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  id?: string;
  children: ReactNode;
}) {
  return (
    <section className={styles.section} id={id} aria-labelledby={id ? id + "-title" : undefined}>
      <div className={styles.sectionHead}>
        <div className={styles.stack}>
          <h2 id={id ? id + "-title" : undefined} className={styles.sectionTitle}>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
      {children}
    </section>
  );
}
