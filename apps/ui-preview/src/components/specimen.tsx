import type { ReactNode } from "react";
import styles from "./specimen.module.css";

/** One component on the catalogue: its name, when to use it, then each of its states. */
export function Specimen({ title, intro, wide, children }: { title: string; intro?: ReactNode; wide?: boolean; children: ReactNode }) {
  return (
    <section className={styles.specimen} aria-label={title}>
      <div className={styles.head}>
        <h2>{title}</h2>
        {intro && <p className={styles.intro}>{intro}</p>}
      </div>
      <div className={wide ? `${styles.states} ${styles.wide}` : styles.states}>{children}</div>
    </section>
  );
}

/** One state of a component, named the way design.md names it. */
export function State({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className={styles.state}>
      <h3 className={styles.stateTitle}>{name}</h3>
      {children}
    </div>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <div className={styles.row}>{children}</div>;
}

/** The ink band the top bar sits on, for slot components shown out of the shell. */
export function InkBand({ children }: { children: ReactNode }) {
  return <div className={`surface-ink ${styles.ink}`}>{children}</div>;
}
