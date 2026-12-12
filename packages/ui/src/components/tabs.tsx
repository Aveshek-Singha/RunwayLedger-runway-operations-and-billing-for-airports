"use client";

import { type KeyboardEvent, type ReactNode, useId, useRef } from "react";
import styles from "./tabs.module.css";

export type TabItem = { id: string; label: string; content: ReactNode; disabled?: boolean };

export type TabsProps = {
  /** Names the tab list, such as `Invoice status`. */
  label: string;
  tabs: TabItem[];
  /** The selected tab's id. Keep it in the URL so a reload or a shared link lands on the same tab. */
  value: string;
  onChange: (id: string) => void;
};

/** Tabs with one tab stop, arrow keys, Home and End, and automatic activation. */
export function Tabs({ label, tabs, value, onChange }: TabsProps) {
  const base = useId();
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const enabled = tabs.filter((tab) => !tab.disabled);
  const selected = tabs.find((tab) => tab.id === value && !tab.disabled) ?? enabled[0];

  function move(event: KeyboardEvent<HTMLButtonElement>, from: string) {
    const index = enabled.findIndex((tab) => tab.id === from);
    let next: TabItem | undefined;
    if (event.key === "ArrowRight") next = enabled[(index + 1) % enabled.length];
    else if (event.key === "ArrowLeft") next = enabled[(index - 1 + enabled.length) % enabled.length];
    else if (event.key === "Home") next = enabled[0];
    else if (event.key === "End") next = enabled.at(-1);
    if (!next) return;
    event.preventDefault();
    refs.current.get(next.id)?.focus();
    onChange(next.id);
  }

  const tabId = (id: string) => `${base}-tab-${id}`;
  const panelId = (id: string) => `${base}-panel-${id}`;

  return (
    <div className={styles.tabs}>
      <div role="tablist" aria-label={label} className={styles.list}>
        {tabs.map((tab) => {
          const isSelected = tab.id === selected?.id;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                if (node) refs.current.set(tab.id, node);
                else refs.current.delete(tab.id);
              }}
              type="button"
              role="tab"
              id={tabId(tab.id)}
              aria-selected={isSelected}
              aria-controls={isSelected ? panelId(tab.id) : undefined}
              tabIndex={isSelected ? 0 : -1}
              disabled={tab.disabled}
              className={styles.tab}
              onClick={() => onChange(tab.id)}
              onKeyDown={(event) => move(event, tab.id)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {selected && (
        <div role="tabpanel" id={panelId(selected.id)} aria-labelledby={tabId(selected.id)} tabIndex={0} className={styles.panel}>
          {selected.content}
        </div>
      )}
    </div>
  );
}
