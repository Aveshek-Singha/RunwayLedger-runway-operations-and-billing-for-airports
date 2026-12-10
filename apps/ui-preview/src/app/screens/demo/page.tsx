"use client";

import { useState } from "react";
import { AIRPORT_ROLES, type AirportRole } from "@runwayledger/contracts";
import { Button, ErrorState, LoadingState, RadioGroup } from "@runwayledger/ui";
import { airports } from "@/mocks/airports";
import { SAMPLE_USERS } from "@/screens/registry";
import { usePreviewState, useNotSent, useRetry } from "@/screens/preview-state";
import styles from "@/screens/screens.module.css";

const ROLE_JOBS: Record<AirportRole, string> = {
  airport_admin: "Sets up runways, stands, Operators, aircraft, Tariffs and users.",
  atc: "Records landings, holding, take-offs and corrections on the live board.",
  finance: "Reviews draft Invoices, issues them, and records Credit Notes and payments.",
  management: "Watches the live board and reads the operations and revenue reports.",
};

export default function DemoScreen() {
  const preview = usePreviewState();
  const retry = useRetry();
  const notSent = useNotSent();
  const [airport, setAirport] = useState<string | null>(airports[0]!.iataCode);
  const [role, setRole] = useState<string | null>(null);
  const [error, setError] = useState<string>();

  return (
    <>
      <p className={styles.wordmark}>RunwayLedger</p>
      <h1>Try the RunwayLedger demo</h1>
      <p>Runway operations and billing for two sample Airports, DAC and CXB, with a few days of Movements, Invoices and payments already recorded. Pick an Airport and a role; nothing you do reaches a real Airport.</p>
      {preview === "loading" ? (
        <LoadingState label="Waking up the demo…" lines={4} />
      ) : preview === "error" ? (
        <ErrorState title="Too many demo sign-ins" message="The demo limits how often it can be entered. Wait a minute, then try again." onRetry={retry} retryLabel="Try again" />
      ) : (
        <form
          className={styles.form}
          aria-label="Enter the demo"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!role) {
              setError("Choose the role to try.");
              return;
            }
            setError(undefined);
            notSent("Demo sign-in");
          }}
        >
          <RadioGroup
            legend="Airport"
            name="airport"
            value={airport}
            onChange={setAirport}
            options={airports.map((item) => ({ value: item.iataCode, label: `${item.iataCode}, ${item.name}` }))}
          />
          <RadioGroup
            legend="Role"
            name="role"
            value={role}
            onChange={(value) => {
              setRole(value);
              setError(undefined);
            }}
            error={error}
            hint="Each role sees only its own screens."
            options={AIRPORT_ROLES.map((item) => ({ value: item, label: `${SAMPLE_USERS[item].roleLabel}: ${ROLE_JOBS[item]}` }))}
          />
          <div className={styles.formActions}>
            <Button type="submit" variant="primary">Enter the demo</Button>
          </div>
        </form>
      )}
    </>
  );
}
