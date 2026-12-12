"use client";

import { useState } from "react";
import type { Arrival } from "@runwayledger/contracts";
import { Button, DataTable } from "@runwayledger/ui";
import { afterLandingClearance, landingQueue } from "@/mocks/movements";
import { AirportMeta, Screen, Section } from "@/screens/kit";
import { MovementRequestForm } from "@/screens/movement-request-form";
import { arrivalColumns, clearedArrivalColumns } from "@/screens/movement-columns";
import { useRetry, useRows } from "@/screens/preview-state";
import { DELAY_CHOICE, RUNWAY_CHOICE, STAND_CHOICE, type Step, StepDialog } from "@/screens/step-dialog";
import styles from "@/screens/screens.module.css";

export default function ArrivalsScreen() {
  const retry = useRetry();
  const queue = useRows(landingQueue());
  const cleared = useRows(afterLandingClearance);
  const [step, setStep] = useState<Step | null>(null);

  const queueActions = (arrival: Arrival) => (
    <span className={styles.actionStack}>
      <Button
        size="small"
        aria-label={`Clear to land: ${arrival.flightNumber}`}
        onClick={() => setStep({ title: `Clear ${arrival.flightNumber} to land?`, body: <p>Clears it on the runway you choose. A runway that is closed or under maintenance cannot be chosen.</p>, confirmLabel: "Clear to land", choice: RUNWAY_CHOICE })}
      >
        Clear to land
      </Button>
      <Button
        size="small"
        aria-label={`${arrival.latestEntry.state === "holding" ? "Update holding reason" : "Place in holding"}: ${arrival.flightNumber}`}
        onClick={() =>
          setStep({
            title: arrival.latestEntry.state === "holding" ? `Update ${arrival.flightNumber}'s holding reason?` : `Place ${arrival.flightNumber} in holding?`,
            body: <p>Holding minutes count from the first reason until landing clearance, and the Holding charge prices them.</p>,
            confirmLabel: arrival.latestEntry.state === "holding" ? "Update holding reason" : "Place in holding",
            choice: DELAY_CHOICE,
          })
        }
      >
        {arrival.latestEntry.state === "holding" ? "Update reason" : "Hold"}
      </Button>
    </span>
  );

  const clearedActions = (arrival: Arrival) =>
    arrival.latestEntry.state === "cleared_to_land" ? (
      <Button size="small" aria-label={`Record landing: ${arrival.flightNumber}`} onClick={() => setStep({ title: `Record ${arrival.flightNumber}'s landing?`, body: <p>Records the landing at the current time, on runway {arrival.latestEntry.runway?.designator}.</p>, confirmLabel: "Record landing" })}>
        Record landing
      </Button>
    ) : (
      <Button size="small" aria-label={`Assign stand: ${arrival.flightNumber}`} onClick={() => setStep({ title: `Assign ${arrival.flightNumber} a stand?`, body: <p>Only a free stand can be chosen.</p>, confirmLabel: "Assign stand", choice: STAND_CHOICE })}>
        Assign stand
      </Button>
    );

  return (
    <Screen
      title="Arrivals"
      description="Request a landing, then take each Arrival through holding, clearance, landing and a stand. ATC records each step; Management sees the same board without its actions."
      meta={<AirportMeta extra={<span role="status">Live</span>} />}
      actions={<Button onClick={retry}>Refresh board</Button>}
    >
      <Section title="Request landing">
        <MovementRequestForm />
      </Section>
      <Section title="Landing clearance queue" description="Emergency first, then priority, then the time of the request.">
        <DataTable
          caption="Landing clearance queue"
          variant="board"
          columns={arrivalColumns}
          state={queue}
          rowKey={(arrival) => arrival.id}
          rowActions={queueActions}
          empty={{ title: "No aircraft awaiting landing clearance" }}
          onRetry={retry}
        />
      </Section>
      <Section title="After landing clearance" description="Cleared Arrivals until they land, then until they reach a stand.">
        <DataTable
          caption="After landing clearance"
          columns={clearedArrivalColumns}
          state={cleared}
          rowKey={(arrival) => arrival.id}
          rowActions={clearedActions}
          empty={{ title: "No Arrivals between clearance and a stand" }}
          onRetry={retry}
        />
      </Section>
      <StepDialog step={step} onClose={() => setStep(null)} />
    </Screen>
  );
}
