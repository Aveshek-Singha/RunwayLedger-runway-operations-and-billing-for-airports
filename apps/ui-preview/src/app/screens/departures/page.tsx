"use client";

import { useState } from "react";
import type { Departure } from "@runwayledger/contracts";
import { Button, DataTable } from "@runwayledger/ui";
import { afterTakeoffClearance, takeoffQueue } from "@/mocks/movements";
import { AirportMeta, Screen, Section } from "@/screens/kit";
import { MovementRequestForm } from "@/screens/movement-request-form";
import { clearedDepartureColumns, departureColumns } from "@/screens/movement-columns";
import { useRetry, useRows } from "@/screens/preview-state";
import { DELAY_CHOICE, RUNWAY_CHOICE, type Step, StepDialog } from "@/screens/step-dialog";
import styles from "@/screens/screens.module.css";

export default function DeparturesScreen() {
  const retry = useRetry();
  const queue = useRows(takeoffQueue());
  const cleared = useRows(afterTakeoffClearance);
  const [step, setStep] = useState<Step | null>(null);

  const queueActions = (departure: Departure) => {
    const waiting = departure.latestEntry.state === "waiting_at_stand";
    return (
      <span className={styles.actionStack}>
        <Button
          size="small"
          aria-label={`Clear for take-off: ${departure.flightNumber}`}
          onClick={() => setStep({ title: `Clear ${departure.flightNumber} for take-off?`, body: <p>The same runway rules as landing apply: a closed runway, or one under maintenance, cannot be chosen.</p>, confirmLabel: "Clear for take-off", choice: RUNWAY_CHOICE })}
        >
          Clear for take-off
        </Button>
        <Button
          size="small"
          aria-label={`${waiting ? "Update waiting reason" : "Wait at stand"}: ${departure.flightNumber}`}
          onClick={() =>
            setStep({
              title: waiting ? `Update ${departure.flightNumber}'s waiting reason?` : `Hold ${departure.flightNumber} at its stand?`,
              body: <p>Waiting counts from the first reason until take-off clearance.</p>,
              confirmLabel: waiting ? "Update waiting reason" : "Wait at stand",
              choice: DELAY_CHOICE,
            })
          }
        >
          {waiting ? "Update reason" : "Wait at stand"}
        </Button>
      </span>
    );
  };

  return (
    <Screen
      title="Departures"
      description="Request a take-off, paired with the Arrival that brought the aircraft in when there is one, then take it through waiting, clearance and departure."
      meta={<AirportMeta extra={<span role="status">Live</span>} />}
      actions={<Button onClick={retry}>Refresh board</Button>}
    >
      <Section title="Request take-off">
        <MovementRequestForm takeoff />
      </Section>
      <Section title="Take-off clearance queue" description="Emergency first, then priority, then the time of the request. A take-off with no recorded Arrival says so.">
        <DataTable
          caption="Take-off clearance queue"
          variant="board"
          columns={departureColumns}
          state={queue}
          rowKey={(departure) => departure.id}
          rowActions={queueActions}
          empty={{ title: "No aircraft awaiting take-off clearance" }}
          onRetry={retry}
        />
      </Section>
      <Section title="After take-off clearance" description="Cleared take-offs until the departure is recorded, which frees the runway and the stand.">
        <DataTable
          caption="After take-off clearance"
          columns={clearedDepartureColumns}
          state={cleared}
          rowKey={(departure) => departure.id}
          rowActions={(departure) => (
            <Button size="small" aria-label={`Record departure: ${departure.flightNumber}`} onClick={() => setStep({ title: `Record ${departure.flightNumber}'s departure?`, body: <p>Records the departure at the current time and frees runway {departure.latestEntry.runway?.designator} and stand {departure.latestEntry.stand?.designator}.</p>, confirmLabel: "Record departure" })}>
              Record departure
            </Button>
          )}
          empty={{ title: "No take-offs between clearance and departure" }}
          onRetry={retry}
        />
      </Section>
      <StepDialog step={step} onClose={() => setStep(null)} />
    </Screen>
  );
}
