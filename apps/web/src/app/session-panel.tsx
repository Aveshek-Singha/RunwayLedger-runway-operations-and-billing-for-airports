"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AIRPORT_ADMIN_ROLE, isAirportRole, LIVE_BOARD_ROLES, OPERATIONS_REPORT_ROLES, REVENUE_REPORT_ROLES, SUPER_ADMIN_ROLE } from "@runwayledger/contracts";
import { authClient } from "@/lib/auth-client";
import { AirportSwitcher } from "./airport-switcher";

export function SessionPanel() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();

  if (isPending) return null;
  if (!session) {
    return (
      <p>
        <Link href="/sign-in">Sign in</Link>
      </p>
    );
  }

  const isSuperAdmin = session.user.role === SUPER_ADMIN_ROLE;
  return (
    <section>
      <p>
        Signed in as {session.user.name} ({session.user.email}){" "}
        <button
          type="button"
          onClick={async () => {
            await authClient.signOut();
            router.refresh();
          }}
        >
          Sign out
        </button>
      </p>
      <p>
        <Link href="/aircraft-types">Aircraft type catalogue</Link>
      </p>
      {isSuperAdmin ? (
        <p>
          <Link href="/admin/airports">Manage Airports</Link>
        </p>
      ) : (
        <AirportSession />
      )}
    </section>
  );
}

function AirportSession() {
  const { data: activeRole } = authClient.useActiveMemberRole();
  const role = activeRole?.role ?? "";

  return (
    <>
      <AirportSwitcher />
      {LIVE_BOARD_ROLES.some((allowed) => allowed === role) && <p><Link href="/arrivals">Live clearance board</Link></p>}
      {isAirportRole(role) && <p><Link href="/movements">Movement history</Link></p>}
      {[...OPERATIONS_REPORT_ROLES, ...REVENUE_REPORT_ROLES].some((allowed) => allowed === role) &&
        <p><Link href="/reports">Reports</Link></p>}
      {role === "finance" && <p><Link href="/invoices">Invoices</Link></p>}
      {activeRole?.role && (
        <p>
          <Link href="/configuration">Runways and operating hours</Link>
        </p>
      )}
      {isAirportRole(role) && role !== "atc" && (
        <p><Link href="/exchange-rates">Exchange rates</Link></p>
      )}
      {role === AIRPORT_ADMIN_ROLE && (
        <>
          <p><Link href="/airport-registry">Stands, Operators and aircraft</Link></p>
          <p><Link href="/tariffs">Tariff versions</Link></p>
          <p><Link href="/admin/users">Manage Airport users</Link></p>
        </>
      )}
    </>
  );
}
