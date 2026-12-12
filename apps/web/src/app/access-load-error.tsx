"use client";

import { ErrorState } from "@runwayledger/ui";
import { authClient } from "@/lib/auth-client";

type FailedLookup = { refetch: () => unknown };

export function useAirportAccess() {
  const session = authClient.useSession();
  const airport = authClient.useActiveOrganization();
  const role = authClient.useActiveMemberRole();
  // Ignore downstream lookup failures when there is no session or selected Airport.
  const loading = session.isPending || Boolean(session.data && (airport.isPending || (airport.data && role.isPending)));
  const failed = session.error ? session
    : session.data && airport.error ? airport
      : session.data && airport.data && role.error ? role
        : null;
  return { session, airport, role, loading, failed };
}

export function AccessLoadError({ lookup }: { lookup: FailedLookup }) {
  return <ErrorState title="Could not check access" message="Check your connection, then retry." onRetry={() => void lookup.refetch()} />;
}
