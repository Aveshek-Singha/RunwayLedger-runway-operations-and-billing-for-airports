"use client";

import { type AnchorHTMLAttributes, type ComponentType, type KeyboardEvent, type ReactNode, useId, useRef, useState } from "react";
import styles from "./app-shell.module.css";

export type NavItem = { label: string; href: string; current?: boolean };
export type NavGroup = { label: string; items: NavItem[] };

/** Next's Link, or a plain anchor. */
export type LinkComponent = ComponentType<AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }>;

export type AppShellProps = {
  /** Destinations, grouped by the job they serve. Show only what the user's role may open. */
  navigation: NavGroup[];
  /** The Airport switcher slot, in the top bar. */
  airportSwitcher?: ReactNode;
  /** The signed-in user slot, in the top bar. */
  user?: ReactNode;
  homeHref?: string;
  linkComponent?: LinkComponent;
  children: ReactNode;
};

const MAIN_ID = "main-content";

/**
 * The frame every signed-in screen sits in: an ink top bar with the Airport switcher and the user,
 * and a grouped sidebar that folds into a menu under 60rem.
 */
export function AppShell({ navigation, airportSwitcher, user, homeHref = "/", linkComponent: Link = "a" as unknown as LinkComponent, children }: AppShellProps) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLButtonElement>(null);
  const navId = useId();

  function closeOnEscape(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "Escape" || !open) return;
    setOpen(false);
    menuRef.current?.focus();
  }

  return (
    <>
      <a className={styles.skip} href={`#${MAIN_ID}`}>Skip to content</a>
      <header role="banner" className={styles.bar}>
        <button
          ref={menuRef}
          type="button"
          className={styles.menuButton}
          aria-expanded={open}
          aria-controls={navId}
          onClick={() => setOpen((value) => !value)}
        >
          Menu
        </button>
        <Link href={homeHref} className={styles.wordmark} aria-label="RunwayLedger home">
          RunwayLedger
        </Link>
        <div className={styles.slots}>
          {airportSwitcher}
          {user}
        </div>
      </header>
      <div className={styles.frame}>
        <nav id={navId} aria-label="Main" className={styles.nav} data-open={open} onKeyDown={closeOnEscape}>
          <div className={styles.navInner}>
            {navigation.map((group) => (
              <NavSection key={group.label} group={group} Link={Link} onNavigate={() => setOpen(false)} />
            ))}
          </div>
        </nav>
        <main id={MAIN_ID} tabIndex={-1} className={styles.main}>
          <div className={styles.inner}>{children}</div>
        </main>
      </div>
    </>
  );
}

function NavSection({ group, Link, onNavigate }: { group: NavGroup; Link: LinkComponent; onNavigate: () => void }) {
  const labelId = useId();
  return (
    <div>
      <p id={labelId} className={styles.groupLabel}>{group.label}</p>
      <ul className={styles.list} aria-labelledby={labelId}>
        {group.items.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className={styles.link} aria-current={item.current ? "page" : undefined} onClick={onNavigate}>
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
