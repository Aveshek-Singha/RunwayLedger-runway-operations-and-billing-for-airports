"use client";

import Link from "next/link";
import type { AirportRole } from "@runwayledger/contracts";
import { type Column, DataTable, EmptyState, ErrorState, LoadingState } from "@runwayledger/ui";
import { SAMPLE_USERS } from "@/screens/registry";
import { usePreviewState, useRetry } from "@/screens/preview-state";
import styles from "@/screens/screens.module.css";
import { Screen, Section } from "@/screens/kit";

type RoleRow = { role: AirportRole; screens: { label: string; href: string }[] };

/** What each role opens from home, as apps/web's session panel decides it. */
const ROLE_ROWS: RoleRow[] = [
  { role: "atc", screens: [{ label: "Live clearance board", href: "/screens/live-board" }, { label: "Runways and operating hours", href: "/screens/configuration" }] },
  { role: "management", screens: [{ label: "Live clearance board", href: "/screens/live-board" }, { label: "Runways and operating hours", href: "/screens/configuration" }, { label: "Exchange rates", href: "/screens/exchange-rates" }] },
  { role: "finance", screens: [{ label: "Runways and operating hours", href: "/screens/configuration" }, { label: "Exchange rates", href: "/screens/exchange-rates" }] },
  {
    role: "airport_admin",
    screens: [
      { label: "Runways and operating hours", href: "/screens/configuration" },
      { label: "Exchange rates", href: "/screens/exchange-rates" },
      { label: "Stands, Operators and aircraft", href: "/screens/registry" },
      { label: "Tariff versions", href: "/screens/tariffs" },
      { label: "Airport users", href: "/screens/users" },
    ],
  },
];

const columns: Column<RoleRow>[] = [
  { key: "role", header: "Airport role", rowHeader: true, cell: (row) => SAMPLE_USERS[row.role].roleLabel },
  {
    key: "screens",
    header: "Opens from home",
    cell: (row) => (
      <ul className={styles.linkList}>
        {row.screens.map((screen) => (
          <li key={screen.href}><Link className={styles.cellLink} href={screen.href}>{screen.label}</Link></li>
        ))}
      </ul>
    ),
  },
];

export default function HomeScreen() {
  const preview = usePreviewState();
  const retry = useRetry();
  return (
    <Screen
      title="Choose the Airport you work in"
      description="Use Working in, in the top bar. Each Airport's data is its own, and your role there decides what you can open."
      meta={<span>Signed in as Sample Controller, atc@example.com. Every user also opens the Aircraft type catalogue.</span>}
    >
      {preview === "loading" ? (
        <LoadingState label="Loading your Airports…" />
      ) : preview === "error" ? (
        <ErrorState title="Could not load your Airports" message="The API did not answer. Check your connection, then retry." onRetry={retry} />
      ) : preview === "empty" ? (
        <EmptyState title="You are not a member of any Airport yet" description="An Airport Admin adds you to their Airport and gives you a role. Until then, only the Aircraft type catalogue is open to you." />
      ) : (
        <Section title="What each role opens from home">
          <DataTable caption="Screens each Airport role opens" columns={columns} state={{ status: "ready", rows: ROLE_ROWS }} rowKey={(row) => row.role} />
        </Section>
      )}
    </Screen>
  );
}
