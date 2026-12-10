"use client";

import { type ReactNode, useState } from "react";
import {
  type Aircraft,
  aircraftInputSchema,
  defaultBillingCurrency,
  type Operator,
  operatorInputSchema,
  type Stand,
  standInputSchema,
} from "@runwayledger/contracts";
import { Button, type Column, ConfirmDialog, DataTable, SelectField, Tabs, TextField } from "@runwayledger/ui";
import { activeAirport } from "@/mocks/airports";
import { aircraftTypes, operators, stands } from "@/mocks/registry";
import { fleet } from "@/mocks/setup";
import { FormPanel, Screen, Section, Split } from "@/screens/kit";
import { useNotSent, useRetry, useRows } from "@/screens/preview-state";
import styles from "@/screens/screens.module.css";

type Retiring = { kind: string; name: string; consequence: string };
type Errors = Record<string, string>;

const issuesOf = (issues: { path: PropertyKey[]; message: string }[]): Errors =>
  Object.fromEntries(issues.map((issue) => [String(issue.path[0] ?? "form"), `${issue.message}.`]));

const activeOperators = operators.filter((operator) => !operator.retiredAt);
const typeName = (id: string) => aircraftTypes.find((type) => type.id === id)?.icaoCode ?? "Unknown type";
const operatorName = (id: string) => operators.find((operator) => operator.id === id)?.name ?? "Unknown Operator";

function Actions({ name, onEdit, onRetire }: { name: string; onEdit: () => void; onRetire: () => void }) {
  return (
    <span className={styles.inline}>
      <Button size="small" aria-label={`Edit ${name}`} onClick={onEdit}>Edit</Button>
      <Button size="small" aria-label={`Retire ${name}`} onClick={onRetire}>Retire</Button>
    </span>
  );
}

function Editor({ title, editing, onCancel, onSubmit, children }: { title: string; editing: boolean; onCancel: () => void; onSubmit: (data: FormData) => void; children: ReactNode }) {
  return (
    <FormPanel
      label={title}
      title={title}
      onSubmit={onSubmit}
      actions={
        <>
          <Button type="submit" variant="primary">{editing ? "Save changes" : "Add record"}</Button>
          {editing && <Button variant="quiet" onClick={onCancel}>Cancel</Button>}
        </>
      }
    >
      {children}
    </FormPanel>
  );
}

export default function RegistryScreen() {
  const retry = useRetry();
  const notSent = useNotSent();
  const standRows = useRows(stands);
  const operatorRows = useRows(operators);
  const aircraftRows = useRows(fleet);
  const [tab, setTab] = useState("stands");
  const [stand, setStand] = useState<Stand | null>(null);
  const [operator, setOperator] = useState<Operator | null>(null);
  const [aircraft, setAircraft] = useState<Aircraft | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [retiring, setRetiring] = useState<Retiring | null>(null);
  const [operatorType, setOperatorType] = useState<string>("domestic");

  const save = (what: string, result: { success: true } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } }) => {
    setErrors(result.success ? {} : issuesOf(result.error.issues));
    if (result.success) notSent(what);
  };

  const standColumns: Column<Stand>[] = [{ key: "designator", header: "Stand", rowHeader: true, cell: (row) => row.designator }];
  const operatorColumns: Column<Operator>[] = [
    { key: "name", header: "Operator", rowHeader: true, cell: (row) => row.name },
    { key: "codes", header: "ICAO / IATA", cell: (row) => `${row.icaoCode} / ${row.iataCode ?? "none"}` },
    { key: "type", header: "Operator type", cell: (row) => (row.type === "domestic" ? "Domestic" : "International") },
    { key: "currency", header: "Billing currency", cell: (row) => row.billingCurrency },
    { key: "contact", header: "Billing contact", cell: (row) => row.billingContact },
  ];
  const aircraftColumns: Column<Aircraft>[] = [
    { key: "registration", header: "Registration", rowHeader: true, cell: (row) => row.registration },
    { key: "type", header: "Aircraft type", cell: (row) => typeName(row.aircraftTypeId) },
    { key: "operator", header: "Operator", cell: (row) => operatorName(row.operatorId) },
  ];

  const standsPanel = (
    <Split
      main={
        <DataTable
          caption="Stands"
          columns={standColumns}
          state={standRows}
          rowKey={(row) => row.id}
          rowActions={(row) => <Actions name={`stand ${row.designator}`} onEdit={() => { setStand(row); setErrors({}); }} onRetire={() => setRetiring({ kind: "stand", name: row.designator, consequence: "ATC can no longer assign it to an Arrival." })} />}
          empty={{ title: "No stands yet", description: "ATC needs a stand to finish an Arrival." }}
          onRetry={retry}
        />
      }
      aside={
        <Editor key={stand?.id ?? "new-stand"} title={stand ? `Edit stand ${stand.designator}` : "Add a stand"} editing={stand !== null} onCancel={() => setStand(null)} onSubmit={(data) => save("Stand", standInputSchema.safeParse({ designator: data.get("designator") }))}>
          <TextField label="Designator" name="designator" defaultValue={stand?.designator} maxLength={16} required error={errors.designator} hint="Such as A01." />
        </Editor>
      }
    />
  );

  const operatorsPanel = (
    <Split
      main={
        <DataTable
          caption="Operators"
          columns={operatorColumns}
          state={operatorRows}
          rowKey={(row) => row.id}
          rowActions={(row) => <Actions name={row.name} onEdit={() => { setOperator(row); setOperatorType(row.type); setErrors({}); }} onRetire={() => setRetiring({ kind: "Operator", name: row.name, consequence: "No new aircraft can be registered to it. Its Invoices and balances stay." })} />}
          empty={{ title: "No Operators yet", description: "Add an Operator before registering its aircraft." }}
          onRetry={retry}
        />
      }
      aside={
        <Editor
          key={operator?.id ?? "new-operator"}
          title={operator ? `Edit ${operator.name}` : "Add an Operator"}
          editing={operator !== null}
          onCancel={() => setOperator(null)}
          onSubmit={(data) =>
            save(
              "Operator",
              operatorInputSchema.safeParse({
                name: data.get("name"),
                icaoCode: data.get("icaoCode"),
                iataCode: data.get("iataCode") || null,
                billingContact: data.get("billingContact"),
                type: data.get("type"),
                billingCurrency: data.get("billingCurrency") || null,
              }),
            )
          }
        >
          <TextField label="Name" name="name" defaultValue={operator?.name} maxLength={120} required error={errors.name} />
          <TextField label="ICAO code" name="icaoCode" defaultValue={operator?.icaoCode} maxLength={3} required error={errors.icaoCode} />
          <TextField label="IATA code" name="iataCode" defaultValue={operator?.iataCode ?? ""} maxLength={2} hint="Optional." error={errors.iataCode} />
          <TextField label="Billing contact" name="billingContact" defaultValue={operator?.billingContact} maxLength={240} required error={errors.billingContact} />
          <SelectField label="Operator type" name="type" value={operatorType} onChange={(event) => setOperatorType(event.target.value)} options={[{ value: "domestic", label: "Domestic" }, { value: "international", label: "International" }]} />
          <SelectField
            label="Billing currency"
            name="billingCurrency"
            defaultValue={operator?.billingCurrency ?? ""}
            options={[
              { value: "", label: `Default for Operator type (${defaultBillingCurrency[operatorType as Operator["type"]]})` },
              { value: "BDT", label: "BDT" },
              { value: "USD", label: "USD" },
            ]}
          />
        </Editor>
      }
    />
  );

  const aircraftPanel = (
    <Split
      main={
        <DataTable
          caption="Aircraft"
          columns={aircraftColumns}
          state={aircraftRows}
          rowKey={(row) => row.id}
          rowActions={(row) => <Actions name={row.registration} onEdit={() => { setAircraft(row); setErrors({}); }} onRetire={() => setRetiring({ kind: "aircraft", name: row.registration, consequence: "ATC can no longer request a Movement for it. Its Movements and Invoices stay." })} />}
          empty={{ title: "No aircraft yet", description: "ATC requests Movements for registered aircraft only." }}
          onRetry={retry}
        />
      }
      aside={
        <Editor
          key={aircraft?.id ?? "new-aircraft"}
          title={aircraft ? `Edit ${aircraft.registration}` : "Add an aircraft"}
          editing={aircraft !== null}
          onCancel={() => setAircraft(null)}
          onSubmit={(data) => save("Aircraft", aircraftInputSchema.safeParse({ registration: data.get("registration"), aircraftTypeId: data.get("aircraftTypeId"), operatorId: data.get("operatorId") }))}
        >
          <p className={styles.muted}>Aircraft registration requires an active Operator and an Aircraft type.</p>
          <TextField label="Registration" name="registration" defaultValue={aircraft?.registration} maxLength={20} required error={errors.registration} hint="Such as S2-ABC." />
          <SelectField label="Aircraft type" name="aircraftTypeId" placeholder="Choose an Aircraft type" defaultValue={aircraft?.aircraftTypeId ?? ""} required error={errors.aircraftTypeId && "Choose an Aircraft type."} options={aircraftTypes.map((type) => ({ value: type.id, label: `${type.icaoCode}, ${type.category}` }))} />
          <SelectField label="Operator" name="operatorId" placeholder="Choose an Operator" defaultValue={aircraft?.operatorId ?? ""} required error={errors.operatorId && "Choose an active Operator."} options={activeOperators.map((item) => ({ value: item.id, label: item.name }))} />
        </Editor>
      }
    />
  );

  return (
    <Screen
      title="Stands, Operators and aircraft"
      description={`The records ${activeAirport.name} bills against. Retiring a record hides it from new work and keeps its history.`}
    >
      <Section title="Registry">
        <Tabs
          label="Registry"
          value={tab}
          onChange={(next) => {
            setTab(next);
            setErrors({});
          }}
          tabs={[
            { id: "stands", label: "Stands", content: standsPanel },
            { id: "operators", label: "Operators", content: operatorsPanel },
            { id: "aircraft", label: "Aircraft", content: aircraftPanel },
          ]}
        />
      </Section>
      <ConfirmDialog
        open={retiring !== null}
        title={retiring ? `Retire ${retiring.kind} ${retiring.name}?` : ""}
        confirmLabel="Retire record"
        tone="danger"
        onCancel={() => setRetiring(null)}
        onConfirm={() => {
          notSent("Retire record");
          setRetiring(null);
        }}
      >
        <p>{retiring?.consequence}</p>
      </ConfirmDialog>
    </Screen>
  );
}
