"use client";

import { type Arrival, type TariffRuleInput } from "@runwayledger/contracts";
import {
  AirportTime,
  Button,
  type Column,
  DataTable,
  FilterBar,
  Money,
  PageHeader,
  Pagination,
  SelectField,
  type SortState,
  StatusBadge,
  TextField,
} from "@runwayledger/ui";
import { useMemo, useState } from "react";
import { Specimen, State } from "@/components/specimen";
import { arrivals, arrivalOptions } from "@/mocks/arrivals";
import { tariffVersion } from "@/mocks/billing";
import { operators } from "@/mocks/registry";

const BASIS: Record<TariffRuleInput["basis"], string> = {
  flat: "Flat",
  perPassenger: "Per passenger",
  perCargoKg: "Per kg of cargo",
  per1000KgMtow: "Per 1,000 kg MTOW",
  perParkingNight: "Per parking night",
  perHour: "Per hour",
  perMinute: "Per minute",
  percentage: "Percentage",
};

const rate = (rule: TariffRuleInput) => ("rateMinor" in rule ? rule.rateMinor : 0);
const appliesTo = (rule: TariffRuleInput) =>
  rule.conditions?.direction === "arrival" ? "Arrivals" : rule.conditions?.direction === "departure" ? "Departures" : "Every Movement";

const ruleColumns: Column<TariffRuleInput>[] = [
  { key: "chargeType", header: "Charge", cell: (rule) => rule.chargeType, rowHeader: true, sortable: true },
  { key: "basis", header: "Basis", cell: (rule) => BASIS[rule.basis] },
  { key: "appliesTo", header: "Applies to", cell: appliesTo },
  { key: "rate", header: "Rate", cell: (rule) => <Money minor={rate(rule)} currency="BDT" />, numeric: true, sortable: true },
];

const boardColumns: Column<Arrival>[] = [
  { key: "flight", header: "Flight", cell: (arrival) => arrival.flightNumber, rowHeader: true },
  { key: "state", header: "State", cell: (arrival) => <StatusBadge kind="arrival" state={arrival.latestEntry.state} /> },
  {
    key: "since",
    header: "Since",
    cell: (arrival) => <AirportTime value={arrival.latestEntry.occurredAt} timeZone={arrivalOptions.timezone} style="time" />,
    numeric: true,
    emphasis: true,
  },
  { key: "runway", header: "Runway", cell: (arrival) => arrival.latestEntry.runway?.designator ?? "None yet" },
  { key: "aircraft", header: "Aircraft", cell: (arrival) => arrival.aircraft.registration },
  { key: "operator", header: "Operator", cell: (arrival) => arrival.operator.name },
];

const nextStep: Partial<Record<Arrival["latestEntry"]["state"], string>> = {
  landing_requested: "Clear to land",
  holding: "Clear to land",
  cleared_to_land: "Record landing",
  landed: "Assign stand",
};

function sortRules(rules: TariffRuleInput[], sort: SortState) {
  if (!sort) return rules;
  const factor = sort.direction === "ascending" ? 1 : -1;
  return [...rules].sort((a, b) =>
    sort.key === "rate" ? (rate(a) - rate(b)) * factor : a.chargeType.localeCompare(b.chargeType) * factor,
  );
}

const PAGE_SIZE = 3;

export default function TablesPage() {
  const [sort, setSort] = useState<SortState>({ key: "chargeType", direction: "ascending" });
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState(0);
  const [filterReset, setFilterReset] = useState(0);
  const sorted = useMemo(() => sortRules(tariffVersion.rules, sort), [sort]);
  const pageCount = Math.ceil(sorted.length / PAGE_SIZE);
  const pageRows = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <>
      <PageHeader
        title="Tables"
        description="Dense rows, tabular figures, sortable heads and row actions. Every table shows loading, empty, error and full states. Under 40rem of width each row restacks as a labelled block."
      />
      <Specimen title="Filter bar" intro="Over a table. Apply puts the filters in the URL so a link reproduces the view. On a phone it folds behind a toggle that counts the filters on." wide>
        <State name={filters ? `Filters on: ${filters}` : "No filters on"}>
          <FilterBar
            label="Filter Invoices"
            activeCount={filters}
            onApply={(data) => setFilters([...data.values()].filter((value) => String(value) !== "").length)}
            onClear={() => {
              setFilters(0);
              setFilterReset((reset) => reset + 1);
            }}
          >
            <SelectField key={`operator-${filterReset}`} label="Operator" name="operator" placeholder="Every Operator" options={operators.map((operator) => ({ value: operator.id, label: operator.name }))} />
            <TextField key={`from-${filterReset}`} label="From" name="from" type="date" />
            <TextField key={`to-${filterReset}`} label="To" name="to" type="date" />
          </FilterBar>
        </State>
      </Specimen>
      <Specimen title="Data table" intro="Tariff version from 1 Dec 2026, sample rates in BDT. Sort by charge or rate; the sort and page belong in the URL." wide>
        <State name="Full, sorted, paged, with row actions">
          <DataTable
            caption="Tariff rules"
            columns={ruleColumns}
            state={{ status: "ready", rows: pageRows }}
            rowKey={(rule) => rule.chargeType}
            sort={sort}
            onSortChange={(next) => {
              setSort(next);
              setPage(1);
            }}
            rowActions={(rule) => <Button size="small" aria-label={`Edit ${rule.chargeType}`}>Edit</Button>}
            footer={
              <Pagination
                page={page}
                pageCount={pageCount}
                onPageChange={setPage}
                summary={`Rules ${(page - 1) * PAGE_SIZE + 1} to ${Math.min(page * PAGE_SIZE, sorted.length)} of ${sorted.length}`}
              />
            }
          />
        </State>
        <State name="Loading">
          <DataTable caption="Tariff rules" columns={ruleColumns} state={{ status: "loading" }} rowKey={(rule) => rule.chargeType} skeletonRows={3} />
        </State>
        <State name="Empty">
          <DataTable
            caption="Tariff rules"
            columns={ruleColumns}
            state={{ status: "ready", rows: [] }}
            rowKey={(rule) => rule.chargeType}
            empty={{
              title: "No Tariff rules in this version",
              description: "A Tariff version needs at least one rule before it can price a Movement.",
              action: <Button variant="primary">Add a rule</Button>,
            }}
          />
        </State>
        <State name="Error">
          <DataTable
            caption="Tariff rules"
            columns={ruleColumns}
            state={{ status: "error", message: "The API did not answer. Check your connection, then retry." }}
            rowKey={(rule) => rule.chargeType}
            onRetry={() => {}}
          />
        </State>
      </Specimen>
      <Specimen
        title="Movement board"
        intro="The live board ATC works from: departures signage on the ink band, the time a row is about in amber. The row that just changed blinks its marker once."
        wide
      >
        <State name="Full, one row just updated">
          <DataTable
            caption="Open Arrivals"
            showCaption
            variant="board"
            columns={boardColumns}
            state={{ status: "ready", rows: arrivals }}
            rowKey={(arrival) => arrival.id}
            highlightKey={arrivals[0]!.id}
            rowActions={(arrival) => {
              const step = nextStep[arrival.latestEntry.state];
              return step ? <Button size="small" aria-label={`${step}: ${arrival.flightNumber}`}>{step}</Button> : null;
            }}
          />
        </State>
        <State name="Loading">
          <DataTable caption="Open Arrivals" showCaption variant="board" columns={boardColumns} state={{ status: "loading" }} rowKey={(arrival) => arrival.id} skeletonRows={3} />
        </State>
        <State name="Empty">
          <DataTable
            caption="Open Arrivals"
            showCaption
            variant="board"
            columns={boardColumns}
            state={{ status: "ready", rows: [] }}
            rowKey={(arrival) => arrival.id}
            empty={{ title: "No open Arrivals", description: "Landing requests appear here as ATC records them." }}
          />
        </State>
        <State name="Error">
          <DataTable
            caption="Open Arrivals"
            showCaption
            variant="board"
            columns={boardColumns}
            state={{ status: "error", message: "The live connection dropped. Retry to reconnect." }}
            rowKey={(arrival) => arrival.id}
            onRetry={() => {}}
            errorTitle="Board disconnected"
          />
        </State>
      </Specimen>
    </>
  );
}
