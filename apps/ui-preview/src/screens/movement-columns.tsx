"use client";

import type { Arrival, Departure } from "@runwayledger/contracts";
import { DELAY_REASON_LABELS } from "@runwayledger/contracts";
import { AirportTime, type Column, StatusBadge } from "@runwayledger/ui";
import { activeAirport } from "@/mocks/airports";
import styles from "./screens.module.css";

const tz = activeAirport.timezone;

/** Emergency and priority lead the flight, in words, as the board orders by them. */
function flight(movement: Pick<Arrival, "flightNumber" | "emergency" | "priority">) {
  const flag = movement.emergency ? "Emergency" : movement.priority ? "Priority" : null;
  return flag ? `${movement.flightNumber}, ${flag.toLowerCase()}` : movement.flightNumber;
}

/** How long, then why, on two short lines so every board row keeps one height. */
function delay(reason: Arrival["latestEntry"]["delayReason"], minutes: number, waiting: "in holding" | "waiting") {
  if (!reason) return "None";
  return (
    <span className={styles.cellStack}>
      <span>{minutes} min {waiting}</span>
      <span>{DELAY_REASON_LABELS[reason]}</span>
    </span>
  );
}

/** The queues name the aircraft under its flight, keeping one row per aircraft narrow enough for its actions. */
function flightAndAircraft(movement: Pick<Arrival, "flightNumber" | "emergency" | "priority" | "aircraft">) {
  return (
    <span className={styles.cellStack}>
      <span>{flight(movement)}</span>
      <span>{movement.aircraft.registration}</span>
    </span>
  );
}

export const arrivalColumns: Column<Arrival>[] = [
  { key: "flight", header: "Flight and aircraft", rowHeader: true, cell: flightAndAircraft },
  { key: "state", header: "State", cell: (arrival) => <StatusBadge kind="arrival" state={arrival.latestEntry.state} /> },
  { key: "requested", header: "Requested", emphasis: true, cell: (arrival) => <AirportTime value={arrival.requestedAt} timeZone={tz} style="time" /> },
  { key: "holding", header: "Holding", cell: (arrival) => delay(arrival.latestEntry.delayReason, arrival.holdingMinutes, "in holding") },
  { key: "operator", header: "Operator", cell: (arrival) => arrival.operator.name },
  { key: "load", header: "Load", cell: (arrival) => (arrival.passengers === null ? `${arrival.cargoKg?.toLocaleString("en-GB")} kg cargo` : `${arrival.passengers} passengers`) },
];

export const clearedArrivalColumns: Column<Arrival>[] = [
  { key: "flight", header: "Flight", rowHeader: true, cell: flight },
  { key: "state", header: "State", cell: (arrival) => <StatusBadge kind="arrival" state={arrival.latestEntry.state} /> },
  { key: "since", header: "Since", emphasis: true, cell: (arrival) => <AirportTime value={arrival.latestEntry.occurredAt} timeZone={tz} style="time" /> },
  { key: "runway", header: "Runway", cell: (arrival) => arrival.latestEntry.runway?.designator ?? "None yet" },
  { key: "aircraft", header: "Aircraft", cell: (arrival) => arrival.aircraft.registration },
  { key: "operator", header: "Operator", cell: (arrival) => arrival.operator.name },
];

export const departureColumns: Column<Departure>[] = [
  { key: "flight", header: "Flight and aircraft", rowHeader: true, cell: flightAndAircraft },
  { key: "state", header: "State", cell: (departure) => <StatusBadge kind="departure" state={departure.latestEntry.state} /> },
  { key: "requested", header: "Requested", emphasis: true, cell: (departure) => <AirportTime value={departure.requestedAt} timeZone={tz} style="time" /> },
  { key: "waiting", header: "Waiting", cell: (departure) => delay(departure.latestEntry.delayReason, departure.waitingMinutes, "waiting") },
  { key: "stand", header: "Stand", cell: (departure) => departure.latestEntry.stand?.designator ?? "None" },
  { key: "arrival", header: "Arrival", cell: (departure) => (departure.arrivalId ? `On stand ${Math.floor((departure.timeOnStandMinutes ?? 0) / 60)} h ${(departure.timeOnStandMinutes ?? 0) % 60} min` : "No recorded Arrival") },
  { key: "operator", header: "Operator", cell: (departure) => departure.operator.name },
];

export const clearedDepartureColumns: Column<Departure>[] = [
  { key: "flight", header: "Flight", rowHeader: true, cell: flight },
  { key: "state", header: "State", cell: (departure) => <StatusBadge kind="departure" state={departure.latestEntry.state} /> },
  { key: "since", header: "Since", emphasis: true, cell: (departure) => <AirportTime value={departure.latestEntry.occurredAt} timeZone={tz} style="time" /> },
  { key: "runway", header: "Runway", cell: (departure) => departure.latestEntry.runway?.designator ?? "None yet" },
  { key: "aircraft", header: "Aircraft", cell: (departure) => departure.aircraft.registration },
  { key: "operator", header: "Operator", cell: (departure) => departure.operator.name },
];
