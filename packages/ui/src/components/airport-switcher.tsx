"use client";

import { useId } from "react";
import styles from "./airport-switcher.module.css";

export type SwitcherAirport = { id: string; name: string; iataCode?: string };
export type AirportListState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; airports: SwitcherAirport[] };

export type AirportSwitcherProps = {
  state: AirportListState;
  /** The active Airport, or null before one is chosen. */
  activeId: string | null;
  onChange: (airportId: string) => void;
  disabled?: boolean;
};

/** Chooses the Airport the user works in. Sits in the top bar's slot, on the ink band. */
export function AirportSwitcher({ state, activeId, onChange, disabled }: AirportSwitcherProps) {
  const id = useId();
  if (state.status === "loading") return <p role="status" className={styles.note}>Loading your Airports…</p>;
  if (state.status === "error") return <p role="alert" className={styles.error}>{state.message}</p>;
  if (state.airports.length === 0) return <p className={styles.note}>You are not a member of any Airport yet.</p>;

  return (
    <div className={styles.switcher}>
      <label htmlFor={id} className={styles.label}>Working in</label>
      <span className={styles.control}>
        <select id={id} className={styles.select} value={activeId ?? ""} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
          {!activeId && <option value="" disabled>Choose an Airport</option>}
          {state.airports.map((airport) => (
            <option key={airport.id} value={airport.id}>
              {airport.iataCode ? `${airport.iataCode}, ${airport.name}` : airport.name}
            </option>
          ))}
        </select>
        <span className={styles.chevron} aria-hidden="true" />
      </span>
    </div>
  );
}
