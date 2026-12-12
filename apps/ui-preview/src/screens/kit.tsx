"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Breadcrumbs, type Crumb, type LinkComponent, PageHeader } from "@runwayledger/ui";
import { activeAirport } from "@/mocks/airports";
import styles from "./screens.module.css";

export const NextLink: LinkComponent = ({ href, ...rest }) => <Link href={href} {...rest} />;

/** A screen: its one h1, then its sections. */
export function Screen({
  title,
  description,
  meta,
  actions,
  crumbs,
  children,
}: {
  title: string;
  description?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  crumbs?: Crumb[];
  children: ReactNode;
}) {
  return (
    <div className={styles.screen}>
      <PageHeader
        title={title}
        description={description}
        meta={meta ?? <AirportMeta />}
        actions={actions}
        breadcrumbs={crumbs ? <Breadcrumbs items={crumbs} linkComponent={NextLink} /> : undefined}
      />
      {children}
    </div>
  );
}

/** The Airport and its time zone, the context every Airport screen carries. */
export function AirportMeta({ extra }: { extra?: ReactNode }) {
  return (
    <span className={styles.meta}>
      <span>{activeAirport.iataCode}, {activeAirport.name}</span>
      <span>Times in {activeAirport.timezone}</span>
      {extra}
    </span>
  );
}

export function Section({ title, description, actions, children, id }: { title: string; description?: ReactNode; actions?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section className={styles.section} aria-labelledby={id ? `${id}-title` : undefined} id={id}>
      <div className={styles.sectionHead}>
        <div className={styles.sectionText}>
          <h2 className={styles.sectionTitle} id={id ? `${id}-title` : undefined}>{title}</h2>
          {description && <p className={styles.sectionDescription}>{description}</p>}
        </div>
        {actions && <div className={styles.sectionActions}>{actions}</div>}
      </div>
      {children}
    </section>
  );
}

/** Two columns from 64rem: the work on the left, its context on the right. */
export function Split({ main, aside }: { main: ReactNode; aside: ReactNode }) {
  return (
    <div className={styles.split}>
      <div className={styles.splitMain}>{main}</div>
      <div className={styles.splitAside}>{aside}</div>
    </div>
  );
}

/** Label and value pairs: an Invoice's header, a Movement's details. */
export function Facts({ items, label }: { items: [string, ReactNode][]; label?: string }) {
  return (
    <dl className={styles.facts} aria-label={label}>
      {items.map(([term, value]) => (
        <div key={term} className={styles.fact}>
          <dt className={styles.term}>{term}</dt>
          <dd className={styles.value}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A form whose fields sit in an auto-fitting grid, its actions below. */
export function FormPanel({
  title,
  description,
  onSubmit,
  actions,
  children,
  label,
}: {
  title?: string;
  description?: ReactNode;
  onSubmit: (data: FormData, form: HTMLFormElement) => void;
  actions: ReactNode;
  children: ReactNode;
  label?: string;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [submission, setSubmission] = useState(0);

  useLayoutEffect(() => {
    if (!submission) return;
    const invalid = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (invalid instanceof HTMLFieldSetElement) invalid.querySelector<HTMLInputElement>("input:not(:disabled)")?.focus();
    else invalid?.focus();
  }, [submission]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit(new FormData(event.currentTarget), event.currentTarget);
    setSubmission((count) => count + 1);
  }
  return (
    <form ref={form} className={styles.form} onSubmit={submit} aria-label={label ?? title} noValidate>
      {title && <h3 className={styles.formTitle}>{title}</h3>}
      {description && <p className={styles.formDescription}>{description}</p>}
      <div className={styles.fields}>{children}</div>
      <div className={styles.formActions}>{actions}</div>
    </form>
  );
}

/** A paper sheet that shows a printed document's layout: the Invoice and Credit Note PDFs. */
export function DocumentSheet({ label, children }: { label: string; children: ReactNode }) {
  return (
    <figure className={styles.sheetFrame}>
      <div className={styles.sheet} role="document" aria-label={label}>{children}</div>
      <figcaption className={styles.sheetCaption}>{label}, as the PDF lays it out on A4.</figcaption>
    </figure>
  );
}

/** One line of what happened, kept in the page so it never moves the layout. */
export function Note({ children, tone = "status" }: { children: ReactNode; tone?: "status" | "alert" }) {
  return <p className={tone === "alert" ? styles.noteAlert : styles.note}>{children}</p>;
}
