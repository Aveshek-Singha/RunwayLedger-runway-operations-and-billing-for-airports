"use client";

import Link from "next/link";
import { type Column, DataTable, PageHeader } from "@runwayledger/ui";
import { PAGES } from "./catalogue-frame";

type Entry = { component: string; page: string; states: string };

const entries: Entry[] = [
  { component: "Tokens, type and spacing", page: "/foundations", states: "Reference" },
  { component: "App shell, page header, breadcrumbs, tabs", page: "/navigation", states: "Default, current, menu open, disabled tab" },
  { component: "Airport switcher, signed-in user", page: "/navigation", states: "Loading, empty, error, full" },
  { component: "Data table, pagination, filter bar", page: "/tables", states: "Loading, empty, error, full, sorted" },
  { component: "Movement board", page: "/tables", states: "Loading, empty, error, full, just updated" },
  { component: "Text, number, money, date and time fields", page: "/forms", states: "Default, hint, required, error, disabled" },
  { component: "Select, checkbox, radio group", page: "/forms", states: "Default, chosen, error, disabled" },
  { component: "Buttons, status badges", page: "/feedback", states: "Primary, secondary, danger, quiet, busy, disabled" },
  { component: "Confirm dialog, toast", page: "/feedback", states: "Default, type to confirm, busy, error" },
  { component: "Loading, empty and error states", page: "/feedback", states: "Each on its own" },
];

const label = (href: string) => PAGES.find((page) => page.href === href)?.label ?? href;

const columns: Column<Entry>[] = [
  { key: "component", header: "Component", cell: (entry) => entry.component, rowHeader: true },
  { key: "page", header: "Page", cell: (entry) => <Link href={entry.page}>{label(entry.page)}</Link> },
  { key: "states", header: "States shown", cell: (entry) => entry.states },
];

export default function OverviewPage() {
  return (
    <>
      <PageHeader
        title="RunwayLedger UI"
        description="The design system for runway operations and billing: every component in every state, on sample data. Names, amounts and times here are examples, not records."
        meta="Theme: Wayfind. Rules in design.md at the repo root."
      />
      <DataTable caption="Components" showCaption columns={columns} state={{ status: "ready", rows: entries }} rowKey={(entry) => entry.component} />
    </>
  );
}
