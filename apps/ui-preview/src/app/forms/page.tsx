"use client";

import { type FormEvent, useState } from "react";
import { requestLandingSchema } from "@runwayledger/contracts";
import {
  Button,
  Checkbox,
  DateTimeField,
  FieldError,
  MoneyField,
  NumberField,
  PageHeader,
  RadioGroup,
  SelectField,
  TextField,
} from "@runwayledger/ui";
import { Row, Specimen, State } from "@/components/specimen";
import { activeAirport } from "@/mocks/airports";
import { arrivalOptions } from "@/mocks/arrivals";
import styles from "./forms.module.css";

const routeOptions = [
  { value: "domestic", label: "Domestic" },
  { value: "international", label: "International" },
];
const trafficOptions = [
  { value: "passenger", label: "Passenger" },
  { value: "cargo", label: "Cargo" },
];
const runwayOptions = arrivalOptions.runways.map((runway) => ({
  value: runway.id,
  label: runway.unavailableReason ? `${runway.designator} (${runway.unavailableReason})` : runway.designator,
  disabled: Boolean(runway.unavailableReason),
}));

type Errors = Partial<Record<"flightNumber" | "aircraftId" | "route" | "measure" | "form", string>>;

/** A worked example: the landing request form validated with the shared contract schema. */
function LandingRequestExample() {
  const [traffic, setTraffic] = useState("passenger");
  const [route, setRoute] = useState<string | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [body, setBody] = useState<string>();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const aircraftId = String(data.get("aircraftId") ?? "");
    const measure = String(data.get("measure") ?? "");
    const aircraft = arrivalOptions.aircraft.find((item) => item.id === aircraftId);
    const result = requestLandingSchema.safeParse({
      flightNumber: data.get("flightNumber"),
      aircraftId,
      operatorId: aircraft?.operator.id,
      route: route ?? undefined,
      traffic,
      [traffic === "passenger" ? "passengers" : "cargoKg"]: measure === "" ? undefined : Number(measure),
    });
    if (result.success) {
      setErrors({});
      setBody(JSON.stringify(result.data, null, 2));
      return;
    }
    setBody(undefined);
    const next: Errors = {};
    for (const issue of result.error.issues) {
      const field = String(issue.path[0] ?? "form");
      const key = field === "passengers" || field === "cargoKg" ? "measure" : field === "operatorId" ? "aircraftId" : field;
      if (key in next) continue;
      next[key as keyof Errors] =
        key === "aircraftId" ? "Choose an aircraft." : key === "route" ? "Choose a route." : key === "measure" ? "Enter a count of zero or more." : issue.message;
    }
    setErrors(next);
    const first = event.currentTarget.querySelector<HTMLElement>("[aria-invalid='true']");
    first?.focus();
  }

  return (
    <form className={styles.form} noValidate onSubmit={submit}>
      <TextField label="Flight number" name="flightNumber" autoComplete="off" required error={errors.flightNumber} hint="As filed, such as EX 101." />
      <SelectField
        label="Aircraft"
        name="aircraftId"
        required
        placeholder="Choose aircraft"
        options={arrivalOptions.aircraft.map((item) => ({ value: item.id, label: `${item.registration}, ${item.operator.name}` }))}
        error={errors.aircraftId}
      />
      <RadioGroup legend="Route" name="route" options={routeOptions} value={route} onChange={setRoute} error={errors.route} required />
      <RadioGroup legend="Traffic" name="traffic" options={trafficOptions} value={traffic} onChange={setTraffic} />
      <NumberField
        key={traffic}
        label={traffic === "passenger" ? "Passengers" : "Cargo"}
        unit={traffic === "passenger" ? undefined : "kg"}
        name="measure"
        min={0}
        step={traffic === "passenger" ? 1 : "any"}
        required
        error={errors.measure}
      />
      <div className={styles.actions}>
        <Button type="submit" variant="primary">Request landing</Button>
      </div>
      {body && (
        <figure className={styles.body}>
          <figcaption>Valid. The request body the web app would send; the preview sends nothing.</figcaption>
          <pre>{body}</pre>
        </figure>
      )}
    </form>
  );
}

export default function FormsPage() {
  const [landedAt, setLandedAt] = useState<string | null>("2026-12-10T03:30:00.000Z");
  const [traffic, setTraffic] = useState<string | null>("passenger");

  return (
    <>
      <PageHeader
        title="Forms"
        description="A visible label above every field, the hint or the error in one line below, a border that never changes width. Money is typed in major units and handed on in minor units; times are typed in the Airport's time zone and handed on in UTC."
      />
      <Specimen title="Text field">
        <State name="Default with hint">
          <TextField label="Flight number" hint="As filed, such as EX 101." />
        </State>
        <State name="Required, filled">
          <TextField label="Billing contact" required defaultValue="billing@example.com" type="email" />
        </State>
        <State name="Error">
          <TextField label="ICAO code" defaultValue="EX1" error="ICAO code must be 3 letters." />
        </State>
        <State name="Disabled">
          <TextField label="Invoice number" defaultValue="0042" disabled hint="Assigned when the Invoice is issued." />
        </State>
      </Specimen>
      <Specimen title="Number field" intro="Counts and measures. The unit sits at the right edge and joins the field's name.">
        <State name="Count">
          <NumberField label="Passengers" defaultValue={64} min={0} step={1} />
        </State>
        <State name="With unit">
          <NumberField label="Cargo" unit="kg" defaultValue={12000} min={0} />
        </State>
        <State name="Error">
          <NumberField label="Seats" defaultValue={-1} error="Seats must be zero or greater." />
        </State>
        <State name="Disabled">
          <NumberField label="MTOW" unit="kg" defaultValue={78000} disabled hint="From the shared Aircraft type catalogue." />
        </State>
      </Specimen>
      <Specimen title="Money field" intro="BDT or USD, two decimal places. The form submits minor units (paisa, cents), never a float. Type 12.345 and leave the field to see its own check.">
        <State name="BDT">
          <MoneyField label="Rate" currency="BDT" name="rateMinor" defaultValue={50000} />
        </State>
        <State name="USD, empty">
          <MoneyField label="Payment amount" currency="USD" name="amountMinor" hint="Part payments are allowed." />
        </State>
        <State name="Error">
          <MoneyField label="Credit Note amount" currency="USD" defaultValue={150000} error="A Credit Note cannot exceed what is left of its Invoice: USD 1,200.00." />
        </State>
        <State name="Disabled">
          <MoneyField label="Invoice total" currency="BDT" defaultValue={3250000} disabled hint="Issued Invoices never change." />
        </State>
      </Specimen>
      <Specimen title="Date and time" intro={`Entered and shown in the Airport's time zone, stored as UTC. ${activeAirport.iataCode} uses ${activeAirport.timezone}.`}>
        <State name="Filled">
          <DateTimeField label="Landing time" timeZone={activeAirport.timezone} value={landedAt} onChange={setLandedAt} />
        </State>
        <State name="Error">
          <DateTimeField label="Departure time" timeZone={activeAirport.timezone} value={null} onChange={() => {}} error="Enter the departure time." required />
        </State>
        <State name="Date only">
          <TextField label="Effective date" type="date" defaultValue="2026-12-01" hint="Exchange rates and Tariff versions start on a day." />
        </State>
        <State name="Disabled">
          <DateTimeField label="Issued at" timeZone={activeAirport.timezone} value="2026-12-10T05:00:00.000Z" onChange={() => {}} disabled />
        </State>
      </Specimen>
      <Specimen title="Select">
        <State name="Placeholder, an unavailable option">
          <SelectField label="Runway" placeholder="Choose runway" options={runwayOptions} hint="A closed runway cannot be chosen." />
        </State>
        <State name="Chosen">
          <SelectField label="Billing currency" defaultValue="USD" options={[{ value: "BDT", label: "BDT" }, { value: "USD", label: "USD" }]} />
        </State>
        <State name="Error">
          <SelectField label="Stand" placeholder="Choose stand" required options={arrivalOptions.stands.map((stand) => ({ value: stand.id, label: stand.designator }))} error="Choose a stand." />
        </State>
        <State name="Disabled">
          <SelectField label="Airport role" defaultValue="atc" disabled options={[{ value: "atc", label: "ATC" }, { value: "finance", label: "Finance" }]} />
        </State>
      </Specimen>
      <Specimen title="Checkbox and radio group">
        <State name="Checkbox">
          <Row>
            <Checkbox label="Priority" />
            <Checkbox label="Emergency" defaultChecked />
          </Row>
          <Checkbox label="Include retired runways" disabled />
          <Checkbox label="I checked the charge lines" error="Check the charge lines before issuing." />
        </State>
        <State name="Radio group">
          <RadioGroup legend="Traffic" name="traffic-demo" options={trafficOptions} value={traffic} onChange={setTraffic} />
        </State>
        <State name="Radio group, error">
          <RadioGroup legend="Route" name="route-demo" options={routeOptions} value={null} onChange={() => {}} error="Choose a route." required />
        </State>
        <State name="Radio group, disabled">
          <RadioGroup legend="Operator type" name="type-demo" options={routeOptions} value="domestic" onChange={() => {}} disabled />
        </State>
      </Specimen>
      <Specimen title="Field errors in a form" intro="Submit empty to see every error at once; focus moves to the first invalid field. Checked with the shared requestLandingSchema." wide>
        <State name="Request landing">
          <LandingRequestExample />
        </State>
        <State name="A form-level error">
          <FieldError>Runway 09/27 is not available: closed for maintenance.</FieldError>
        </State>
      </Specimen>
    </>
  );
}
