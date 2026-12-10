"use client";

import { authClient } from "@/lib/auth-client";

/** Lists the Airports the user belongs to and switches the one they are working in. */
export function AirportSwitcher() {
  const { data: airports, isPending } = authClient.useListOrganizations();
  const { data: active } = authClient.useActiveOrganization();

  if (isPending) return <p>Loading your Airports…</p>;
  if (!airports || airports.length === 0) return <p>You are not a member of any Airport yet.</p>;

  return (
    <label>
      Working in{" "}
      <select
        value={active?.id ?? ""}
        onChange={(event) => void authClient.organization.setActive({ organizationId: event.target.value })}
      >
        {!active && (
          <option value="" disabled>
            Choose an Airport
          </option>
        )}
        {airports.map((airport) => (
          <option key={airport.id} value={airport.id}>
            {airport.name}
          </option>
        ))}
      </select>
    </label>
  );
}
