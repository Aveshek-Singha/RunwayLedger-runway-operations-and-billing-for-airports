"use client";

import { useState } from "react";
import { requestLandingSchema, requestTakeoffSchema } from "@runwayledger/contracts";
import { Button, Checkbox, NumberField, SelectField, TextField } from "@runwayledger/ui";
import { arrivalOptions, freeStands } from "@/mocks/arrivals";
import { parkedArrivals } from "@/mocks/movements";
import { FormPanel } from "./kit";
import { useNotSent } from "./preview-state";
import styles from "./screens.module.css";

type Errors = Partial<Record<"flightNumber" | "aircraftId" | "load" | "stand", string>>;

export function MovementRequestForm({ takeoff = false }: { takeoff?: boolean }) {
  const notSent = useNotSent();
  const [traffic, setTraffic] = useState<"passenger" | "cargo">("passenger");
  const [errors, setErrors] = useState<Errors>({});
  const [parked, setParked] = useState("");
  const paired = parkedArrivals.find((arrival) => arrival.id === parked);
  const requestLabel = takeoff ? "Request take-off" : "Request landing";

  return (
    <FormPanel
      label={`${takeoff ? "Take-off" : "Landing"} request details`}
      onSubmit={(data, form) => {
        const aircraft = arrivalOptions.aircraft.find((item) => item.id === (paired?.aircraft.id ?? data.get("aircraft")));
        const count = Number(data.get("load"));
        const parsed = requestLandingSchema.safeParse({
          flightNumber: data.get("flight-number"),
          aircraftId: paired?.aircraft.id ?? aircraft?.id ?? "",
          operatorId: paired?.operator.id ?? aircraft?.operator.id ?? "",
          route: data.get("route"),
          traffic,
          ...(traffic === "passenger" ? { passengers: count } : { cargoKg: count }),
          priority: data.get("priority") === "on",
          emergency: data.get("emergency") === "on",
        });
        const next: Errors = {};
        if (!parsed.success) {
          for (const issue of parsed.error.issues) {
            const key = issue.path[0];
            if (key === "flightNumber") next.flightNumber = issue.message;
            else if (key === "aircraftId" || key === "operatorId") next.aircraftId = "Choose the aircraft.";
            else if (key === "passengers" || key === "cargoKg") next.load = traffic === "passenger" ? "Enter the number of passengers." : "Enter the cargo weight in kg.";
          }
        }
        const stand = freeStands.find(({ id }) => id === data.get("stand"));
        if (takeoff && !paired && !stand) next.stand = "Choose the stand the aircraft is on.";
        if (!String(data.get("load") ?? "").trim()) next.load = traffic === "passenger" ? "Enter the number of passengers." : "Enter the cargo weight in kg.";
        setErrors(next);
        const first = Object.keys(next)[0];
        if (first) {
          form.querySelector<HTMLElement>(`[name="${first === "flightNumber" ? "flight-number" : first === "aircraftId" ? "aircraft" : first === "stand" ? "stand" : "load"}"]`)?.focus();
          return;
        }
        if (!parsed.success) return;
        if (takeoff && !requestTakeoffSchema.safeParse({
          details: parsed.data,
          parking: paired ? { arrivalId: paired.id } : { standId: stand?.id },
        }).success) return;
        notSent(requestLabel);
        form.reset();
        setParked("");
      }}
      actions={<Button type="submit" variant="primary">{requestLabel}</Button>}
    >
      {takeoff && (
        <SelectField
          label="Parked Arrival"
          name="parked-arrival"
          value={parked}
          onChange={(event) => setParked(event.target.value)}
          hint="Pairing gives the time on stand that Parking is priced on."
          options={[{ value: "", label: "No recorded Arrival" }, ...parkedArrivals.map((item) => ({ value: item.id, label: `${item.flightNumber}, ${item.aircraft.registration} on ${item.stand.designator}` }))]}
        />
      )}
      {takeoff && !parked && (
        <SelectField label="Stand" name="stand" placeholder="Choose a free stand" required error={errors.stand}
          options={freeStands.map(({ id, designator }) => ({ value: id, label: designator }))} hint="A take-off without an Arrival is marked as such." />
      )}
      <TextField label="Flight number" name="flight-number" maxLength={24} required error={errors.flightNumber} hint="As filed, such as EX 101." />
      <SelectField
        key={paired?.id ?? "unpaired"}
        label="Aircraft"
        name="aircraft"
        placeholder="Choose aircraft"
        required
        disabled={Boolean(paired)}
        defaultValue={paired?.aircraft.id}
        error={errors.aircraftId}
        options={paired
          ? [{ value: paired.aircraft.id, label: `${paired.aircraft.registration}, ${paired.operator.name}` }]
          : arrivalOptions.aircraft.map((item) => ({ value: item.id, label: `${item.registration}, ${item.operator.name}` }))}
      />
      <SelectField label="Route" name="route" defaultValue="domestic" options={[{ value: "domestic", label: "Domestic" }, { value: "international", label: "International" }]} />
      <SelectField
        label="Traffic"
        name="traffic"
        value={traffic}
        onChange={(event) => setTraffic(event.target.value === "cargo" ? "cargo" : "passenger")}
        options={[{ value: "passenger", label: "Passenger" }, { value: "cargo", label: "Cargo" }]}
      />
      {traffic === "passenger" ? (
        <NumberField key="passengers" label="Passengers" name="load" required error={errors.load} />
      ) : (
        <NumberField key="cargo" label="Cargo" unit="kg" name="load" required error={errors.load} />
      )}
      <div className={styles.stack}>
        <Checkbox label="Priority" name="priority" />
        <Checkbox label="Emergency" name="emergency" hint="Emergency goes first in the queue, then priority." />
      </div>
    </FormPanel>
  );
}
