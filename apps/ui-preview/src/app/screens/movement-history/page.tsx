"use client";

import Link from "next/link";
import { useState } from "react";
import { AirportTime, Button, type Column, DataTable, NumberField, SelectField, TextField } from "@runwayledger/ui";
import { activeAirport } from "@/mocks/airports";
import { arrivals } from "@/mocks/arrivals";
import { dm7History, type HistoryEntry } from "@/mocks/movements";
import { Facts, FormPanel, Screen, Section, Split } from "@/screens/kit";
import { useNotSent, usePreviewState, useRetry, useRows } from "@/screens/preview-state";
import styles from "@/screens/screens.module.css";

const tz = activeAirport.timezone;
const dm7 = arrivals.find((arrival) => arrival.flightNumber === "DM 7")!;

const columns: Column<HistoryEntry>[] = [
  { key: "sequence", header: "Entry", numeric: true, cell: (entry) => entry.sequence },
  { key: "when", header: "When", cell: (entry) => <AirportTime value={entry.occurredAt} timeZone={tz} /> },
  { key: "what", header: "What", rowHeader: true, cell: (entry) => (entry.kind === "correction" ? `Correction: ${entry.title.replace(" corrected", "")}` : entry.title) },
  { key: "detail", header: "Detail", cell: (entry) => entry.detail },
  { key: "by", header: "By", cell: (entry) => entry.actorName },
];

const FIELDS = [
  { value: "passengers", label: "Passengers" },
  { value: "cargoKg", label: "Cargo (kg)" },
];

export default function MovementHistoryScreen() {
  const preview = usePreviewState();
  const retry = useRetry();
  const notSent = useNotSent();
  const history = useRows(dm7History);
  const [errors, setErrors] = useState<Partial<Record<"field" | "value" | "reason", string>>>({});

  return (
    <Screen
      title="Movement history"
      description="Every entry on one Movement, in order, with who recorded it and when. A correction is a new entry naming the field, the old and new values and the reason; earlier entries never change."
      crumbs={[{ label: "Arrivals", href: "/screens/arrivals" }, { label: "DM 7" }]}
    >
      <Split
        main={
          <Section title="DM 7, arrival" description="Current values reflect the latest correction.">
            {preview === "full" && (
              <Facts
                label="DM 7 current values"
                items={[
                  ["Operator", dm7.operator.name],
                  ["Aircraft", dm7.aircraft.registration],
                  ["Route", "International"],
                  ["Passengers", "120, corrected from 112"],
                  ["Runway", "14/32"],
                  ["Holding before clearance", `${dm7.holdingMinutes} min`],
                  ["Landed", <AirportTime key="landed" value={dm7.latestEntry.occurredAt} timeZone={tz} />],
                ]}
              />
            )}
            <DataTable
              caption="DM 7 history"
              columns={columns}
              state={history}
              rowKey={(entry) => String(entry.sequence)}
              empty={{ title: "No entries yet", description: "The landing request is the first entry on every Arrival." }}
              onRetry={retry}
            />
          </Section>
        }
        aside={
          <Section title="Correct a detail" description="For ATC. The original value stays in the history.">
            <FormPanel
              label="Correct a detail of DM 7"
              onSubmit={(data) => {
                const next: typeof errors = {};
                if (!data.get("field")) next.field = "Choose the detail to correct.";
                if (!String(data.get("value") ?? "").trim()) next.value = "Enter the corrected value.";
                if (!String(data.get("reason") ?? "").trim()) next.reason = "Say why the value was wrong.";
                setErrors(next);
                if (Object.keys(next).length === 0) notSent("Correction");
              }}
              actions={<Button type="submit" variant="primary">Record correction</Button>}
            >
              <SelectField label="Detail" name="field" placeholder="Choose a detail" options={FIELDS} required error={errors.field} />
              <NumberField label="Corrected value" name="value" required error={errors.value} />
              <TextField label="Reason" name="reason" required error={errors.reason} hint="Such as: the load sheet was re-counted." />
            </FormPanel>
            <p className={styles.muted}>
              Finance can re-price a draft Invoice from corrected values: <Link href="/screens/draft-arrival">DM 7&apos;s draft Invoice</Link>.
            </p>
          </Section>
        }
      />
    </Screen>
  );
}
