"use client";

import Link from "next/link";
import { isAirportRole, SUPER_ADMIN_ROLE, type AirportRole } from "@runwayledger/contracts";
import { type Column, DataTable, EmptyState, ErrorState, LoadingState, PageHeader } from "@runwayledger/ui";
import { authClient } from "@/lib/auth-client";
import { ApiStatusBadge } from "./api-status-badge";
import { airportRoleLabels, navLinks } from "./nav-links";
import { Section } from "./screen";
import styles from "./screen.module.css";

const columns: Column<AirportRole>[] = [
  { key: "role", header: "Airport role", rowHeader: true, cell: (role) => airportRoleLabels[role] },
  {
    key: "screens",
    header: "Available screens",
    cell: (role) => (
      <ul className={styles.cellStack}>
        {navLinks("/", "user", role).map(({ label, items }) => (
          <li key={label}>{label}: {items.map((item) => item.label).join(", ")}</li>
        ))}
      </ul>
    ),
  },
];

export default function HomePage() {
  const { data: session, isPending, error, refetch } = authClient.useSession();
  const worksAtAirport = session && session.user.role !== SUPER_ADMIN_ROLE;

  return (
    <div className={styles.screen}>
      <PageHeader
        title={worksAtAirport ? "Choose the Airport you work in" : "RunwayLedger"}
        description={worksAtAirport
          ? "Choose an Airport under Working in. Your role at that Airport determines which screens are available in the menu."
          : "Runway operations and billing for airports."}
        meta={session && <span className={styles.wrap}>Signed in as {session.user.name} ({session.user.email})</span>}
        actions={!session && !isPending && <Link href="/sign-in">Sign in</Link>}
      />
      {isPending && <LoadingState label="Loading your session…" />}
      {error && <ErrorState title="Could not load your session" message={error.message ?? "Check your connection, then retry."} onRetry={() => void refetch()} />}
      {worksAtAirport && <AirportAccess />}
      <ApiStatusBadge />
    </div>
  );
}

function AirportAccess() {
  const airports = authClient.useListOrganizations();
  const active = authClient.useActiveOrganization();
  const role = authClient.useActiveMemberRole();

  if (airports.isPending || active.isPending || role.isPending) return <LoadingState label="Loading your Airports…" />;
  if (airports.error) {
    return <ErrorState title="Could not load your Airports" message="Check your connection, then retry." onRetry={() => void airports.refetch()} />;
  }
  if (!airports.data?.length) {
    return <EmptyState title="You are not a member of any Airport yet" description="An Airport Admin can add you to their Airport. The Aircraft types catalogue is available in the menu." />;
  }
  if (active.error || (active.data && role.error)) {
    return <ErrorState title="Could not load Airport access" message="Check your connection, then retry." onRetry={() => {
      if (active.error) void active.refetch();
      else void role.refetch();
    }} />;
  }

  const activeRole = role.data?.role ?? "";
  if (!isAirportRole(activeRole)) return null;

  return (
    <Section title="What you can open from home">
      <DataTable caption="Screens available to your Airport role" className={styles.airportAccess}
        columns={columns} state={{ status: "ready", rows: [activeRole] }} rowKey={(role) => role} />
    </Section>
  );
}
