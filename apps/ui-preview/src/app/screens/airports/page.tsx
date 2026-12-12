"use client";

import { useState } from "react";
import { type Airport, addAirportAdminSchema, createAirportSchema } from "@runwayledger/contracts";
import { Button, type Column, ConfirmDialog, DataTable, NumberField, TextField } from "@runwayledger/ui";
import { airports } from "@/mocks/airports";
import { FormPanel, Screen, Section } from "@/screens/kit";
import { useNotSent, useRetry, useRows } from "@/screens/preview-state";

const columns: Column<Airport>[] = [
  { key: "name", header: "Name", rowHeader: true, cell: (airport) => airport.name },
  { key: "icao", header: "ICAO", cell: (airport) => airport.icaoCode },
  { key: "iata", header: "IATA", cell: (airport) => airport.iataCode },
  { key: "timezone", header: "Time zone", cell: (airport) => airport.timezone },
  { key: "currency", header: "Currency", cell: (airport) => airport.baseCurrency },
  { key: "vat", header: "VAT", numeric: true, cell: (airport) => `${airport.vatRateBasisPoints / 100}%` },
];

type AirportErrors = Partial<Record<"name" | "icaoCode" | "iataCode" | "timezone" | "baseCurrency" | "vat", string>>;
type AdminErrors = Partial<Record<"name" | "email" | "password", string>>;

/** The web app's own rule (apps/web/src/lib/vat.ts): up to two decimals, at most 100%. */
function vatToBasisPoints(percent: string): number | null {
  const match = /^\s*(\d{1,3})(?:\.(\d{1,2}))?\s*$/.exec(percent);
  if (!match) return null;
  const basisPoints = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return basisPoints <= 10_000 ? basisPoints : null;
}

export default function AirportsScreen() {
  const retry = useRetry();
  const notSent = useNotSent();
  const rows = useRows(airports);
  const [errors, setErrors] = useState<AirportErrors>({});
  const [adding, setAdding] = useState<Airport | null>(null);
  const [admin, setAdmin] = useState({ name: "", email: "", password: "" });
  const [adminErrors, setAdminErrors] = useState<AdminErrors>({});

  function closeAdmin() {
    setAdding(null);
    setAdmin({ name: "", email: "", password: "" });
    setAdminErrors({});
  }

  return (
    <Screen
      title="Airports"
      description="Every Airport on RunwayLedger. Each one's data is its own. Create an Airport, then add its first Airport Admin, who sets up the rest."
      meta={<span>Super Admin. Super Admins belong to no Airport, so the top bar has no Airport switcher.</span>}
    >
      <Section title="Airports">
        <DataTable
          caption="Airports"
          columns={columns}
          state={rows}
          rowKey={(airport) => airport.id}
          rowActions={(airport) => (
            <Button size="small" aria-label={`Add an Airport Admin to ${airport.name}`} onClick={() => setAdding(airport)}>
              Add Airport Admin
            </Button>
          )}
          empty={{ title: "No Airports yet", description: "Create the first one below." }}
          onRetry={retry}
        />
      </Section>
      <Section title="Create an Airport">
        <FormPanel
          label="Create an Airport"
          onSubmit={(data) => {
            const vatRateBasisPoints = vatToBasisPoints(String(data.get("vat") ?? ""));
            const parsed = createAirportSchema.safeParse({
              name: data.get("name"),
              icaoCode: data.get("icaoCode"),
              iataCode: data.get("iataCode"),
              timezone: data.get("timezone"),
              baseCurrency: data.get("baseCurrency"),
              vatRateBasisPoints: vatRateBasisPoints ?? 0,
            });
            const next: AirportErrors = {};
            if (vatRateBasisPoints === null) next.vat = "VAT rate must be a percentage such as 15 or 7.5.";
            if (!parsed.success) {
              for (const issue of parsed.error.issues) {
                const key = issue.path[0];
                if (key === "name" || key === "icaoCode" || key === "iataCode" || key === "timezone" || key === "baseCurrency") next[key] = issue.message;
              }
            }
            setErrors(next);
            if (Object.keys(next).length === 0) notSent("Create Airport");
          }}
          actions={<Button type="submit" variant="primary">Create Airport</Button>}
        >
          <TextField label="Name" name="name" required error={errors.name} />
          <TextField label="ICAO code" name="icaoCode" maxLength={4} required error={errors.icaoCode} hint="Four letters, such as VGHS." />
          <TextField label="IATA code" name="iataCode" maxLength={3} required error={errors.iataCode} hint="Three letters, such as DAC." />
          <TextField label="Time zone" name="timezone" defaultValue="Asia/Dhaka" required error={errors.timezone} />
          <TextField label="Base currency" name="baseCurrency" defaultValue="BDT" maxLength={3} required error={errors.baseCurrency} />
          <NumberField label="VAT rate" unit="%" name="vat" defaultValue="15" required error={errors.vat} />
        </FormPanel>
      </Section>
      <ConfirmDialog
        open={adding !== null}
        title={adding ? `Add an Airport Admin to ${adding.name}?` : ""}
        confirmLabel="Add Airport Admin"
        onCancel={closeAdmin}
        onConfirm={() => {
          const parsed = addAirportAdminSchema.safeParse({ name: admin.name, email: admin.email, password: admin.password || undefined });
          const next: AdminErrors = {};
          if (!parsed.success) {
            for (const issue of parsed.error.issues) {
              const key = issue.path[0];
              if (key === "name" || key === "email" || key === "password") next[key] = issue.message;
            }
          }
          setAdminErrors(next);
          if (parsed.success) {
            notSent("Add Airport Admin");
            closeAdmin();
          }
        }}
      >
        <p>An existing user keeps their password. A new user signs in with the password set here.</p>
        <TextField label="Name" value={admin.name} onChange={(event) => setAdmin({ ...admin, name: event.target.value })} required error={adminErrors.name} />
        <TextField label="Email" type="email" value={admin.email} onChange={(event) => setAdmin({ ...admin, email: event.target.value })} required error={adminErrors.email} />
        <TextField label="Password" type="password" autoComplete="new-password" hint="New users only." value={admin.password} onChange={(event) => setAdmin({ ...admin, password: event.target.value })} error={adminErrors.password} />
      </ConfirmDialog>
    </Screen>
  );
}
