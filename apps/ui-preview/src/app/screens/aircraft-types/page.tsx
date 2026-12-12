"use client";

import { useState } from "react";
import { type AircraftType, type AuditEntry, createAircraftTypeSchema } from "@runwayledger/contracts";
import { AirportTime, Button, type Column, DataTable, NumberField, TextField } from "@runwayledger/ui";
import { aircraftTypes } from "@/mocks/registry";
import { aircraftTypeAudit } from "@/mocks/setup";
import { FormPanel, Screen, Section, Split } from "@/screens/kit";
import { useNotSent, useRetry, useRows } from "@/screens/preview-state";

const AUDIT_ACTIONS: Record<AuditEntry["action"], string> = { create: "Created", change: "Changed", retire: "Retired" };
const describe = (value: unknown) =>
  value === null ? "No prior record" : Object.entries(value as Record<string, unknown>).map(([key, item]) => `${key}: ${String(item)}`).join(", ");

const columns: Column<AircraftType>[] = [
  { key: "icao", header: "ICAO code", rowHeader: true, cell: (type) => type.icaoCode },
  { key: "category", header: "Category", cell: (type) => type.category },
  { key: "mtow", header: "MTOW (kg)", numeric: true, cell: (type) => type.mtowKg.toLocaleString("en-GB") },
  { key: "seats", header: "Seats", numeric: true, cell: (type) => type.seats },
];

const auditColumns: Column<AuditEntry>[] = [
  { key: "when", header: "When", cell: (entry) => <AirportTime value={entry.occurredAt} timeZone="UTC" /> },
  { key: "change", header: "Change", rowHeader: true, cell: (entry) => `${AUDIT_ACTIONS[entry.action]} ${aircraftTypes.find((type) => type.id === entry.resourceId)?.icaoCode ?? "Aircraft type"}` },
  { key: "by", header: "By", cell: (entry) => entry.actorName },
  { key: "before", header: "Before", cell: (entry) => describe(entry.before) },
  { key: "after", header: "After", cell: (entry) => describe(entry.after) },
];

type Errors = Partial<Record<"icaoCode" | "category" | "mtowKg" | "seats", string>>;

export default function AircraftTypesScreen() {
  const retry = useRetry();
  const notSent = useNotSent();
  const rows = useRows(aircraftTypes);
  const audit = useRows(aircraftTypeAudit);
  const [editing, setEditing] = useState<AircraftType | null>(null);
  const [errors, setErrors] = useState<Errors>({});

  return (
    <Screen
      title="Aircraft type catalogue"
      description="One catalogue for every Airport. An Aircraft type's MTOW prices landing charges, so a change applies to Movements priced after it; issued Invoices keep the MTOW they were priced on."
      meta={<span>Super Admin. Changes reach every Airport.</span>}
    >
      <Split
        main={
          <>
            <Section title="Aircraft types">
              <DataTable
                caption="Aircraft types"
                columns={columns}
                state={rows}
                rowKey={(type) => type.id}
                rowActions={(type) => (
                  <Button size="small" aria-label={`Edit ${type.icaoCode}`} onClick={() => { setEditing(type); setErrors({}); }}>
                    Edit
                  </Button>
                )}
                empty={{ title: "No Aircraft types yet", description: "Aircraft cannot be registered until a type exists." }}
                onRetry={retry}
              />
            </Section>
            <Section title="Catalogue audit log">
              <DataTable caption="Catalogue audit log" columns={auditColumns} state={audit} rowKey={(entry) => entry.id} empty={{ title: "No catalogue changes yet" }} onRetry={retry} />
            </Section>
          </>
        }
        aside={
          <Section title={editing ? `Edit ${editing.icaoCode}` : "Add an Aircraft type"}>
            <FormPanel
              key={editing?.id ?? "new"}
              label={editing ? `Edit ${editing.icaoCode}` : "Add an Aircraft type"}
              onSubmit={(data) => {
                const parsed = createAircraftTypeSchema.safeParse({
                  icaoCode: data.get("icaoCode"),
                  category: data.get("category"),
                  mtowKg: Number(data.get("mtowKg") || Number.NaN),
                  seats: Number(data.get("seats") || Number.NaN),
                });
                const next: Errors = {};
                if (!parsed.success) {
                  for (const issue of parsed.error.issues) {
                    const key = issue.path[0];
                    if (key === "icaoCode" || key === "category") next[key] = issue.message;
                    if (key === "mtowKg") next.mtowKg = "MTOW must be greater than zero.";
                    if (key === "seats") next.seats = "Seats must be a whole number, zero or greater.";
                  }
                }
                setErrors(next);
                if (parsed.success) notSent(editing ? "Save changes" : "Add Aircraft type");
              }}
              actions={
                <>
                  <Button type="submit" variant="primary">{editing ? "Save changes" : "Add Aircraft type"}</Button>
                  {editing && <Button variant="quiet" onClick={() => { setEditing(null); setErrors({}); }}>Cancel</Button>}
                </>
              }
            >
              <TextField label="ICAO code" name="icaoCode" defaultValue={editing?.icaoCode} maxLength={4} required error={errors.icaoCode} hint="2 to 4 letters or digits, such as A320." />
              <TextField label="Category" name="category" defaultValue={editing?.category} maxLength={80} required error={errors.category} />
              <NumberField label="MTOW" unit="kg" name="mtowKg" defaultValue={editing?.mtowKg} required error={errors.mtowKg} />
              <NumberField label="Seats" name="seats" defaultValue={editing?.seats} required error={errors.seats} />
            </FormPanel>
          </Section>
        }
      />
    </Screen>
  );
}
