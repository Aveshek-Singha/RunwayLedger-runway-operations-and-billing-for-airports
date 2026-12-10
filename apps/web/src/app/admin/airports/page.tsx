"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import {
  type Airport,
  type AirportMember,
  addAirportAdminSchema,
  createAirportSchema,
  SUPER_ADMIN_ROLE,
} from "@runwayledger/contracts";
import { api } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { basisPointsToVatPercent, vatPercentToBasisPoints } from "@/lib/vat";

/** Super Admin: create Airports and add each one's first Airport Admin. */
export default function AirportsAdminPage() {
  const { data: session, isPending } = authClient.useSession();
  const [airports, setAirports] = useState<Airport[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await api<Airport[]>("/airports");
    if (result.ok) setAirports(result.data);
    else setError(result.message);
  }, []);

  const isSuperAdmin = session?.user.role === SUPER_ADMIN_ROLE;
  useEffect(() => {
    if (isSuperAdmin) void load();
  }, [isSuperAdmin, load]);

  if (isPending) return null;
  if (!isSuperAdmin) {
    return (
      <main>
        <p>Only a Super Admin can manage Airports.</p>
        <Link href="/">Home</Link>
      </main>
    );
  }

  return (
    <main>
      <p>
        <Link href="/">Home</Link>
      </p>
      <h1>Airports</h1>
      {error && <p role="alert">{error}</p>}
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>ICAO</th>
            <th>IATA</th>
            <th>Timezone</th>
            <th>Currency</th>
            <th>VAT</th>
            <th>Add Airport Admin</th>
          </tr>
        </thead>
        <tbody>
          {airports.map((airport) => (
            <tr key={airport.id}>
              <td>{airport.name}</td>
              <td>{airport.icaoCode}</td>
              <td>{airport.iataCode}</td>
              <td>{airport.timezone}</td>
              <td>{airport.baseCurrency}</td>
              <td>{basisPointsToVatPercent(airport.vatRateBasisPoints)}</td>
              <td>
                <AddAdminForm airportId={airport.id} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <CreateAirportForm onCreated={load} />
    </main>
  );
}

function CreateAirportForm({ onCreated }: { onCreated: () => Promise<void> }) {
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const vatRateBasisPoints = vatPercentToBasisPoints(String(form.get("vat")));
    if (vatRateBasisPoints === null) {
      setError("VAT rate must be a percentage such as 15 or 7.5");
      return;
    }
    const parsed = createAirportSchema.safeParse({
      name: form.get("name"),
      icaoCode: form.get("icaoCode"),
      iataCode: form.get("iataCode"),
      timezone: form.get("timezone"),
      baseCurrency: form.get("baseCurrency"),
      vatRateBasisPoints,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((issue) => issue.message).join("; "));
      return;
    }
    const result = await api<Airport>("/airports", { method: "POST", body: parsed.data });
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError(null);
    formElement.reset();
    await onCreated();
  }

  return (
    <form onSubmit={onSubmit}>
      <h2>Create an Airport</h2>
      <p>
        <label>
          Name <input name="name" required />
        </label>
      </p>
      <p>
        <label>
          ICAO code <input name="icaoCode" required maxLength={4} />
        </label>{" "}
        <label>
          IATA code <input name="iataCode" required maxLength={3} />
        </label>
      </p>
      <p>
        <label>
          Timezone <input name="timezone" required defaultValue="Asia/Dhaka" />
        </label>{" "}
        <label>
          Base currency <input name="baseCurrency" required defaultValue="BDT" maxLength={3} />
        </label>{" "}
        <label>
          VAT rate (%) <input name="vat" required defaultValue="15" inputMode="decimal" />
        </label>
      </p>
      {error && <p role="alert">{error}</p>}
      <button type="submit">Create Airport</button>
    </form>
  );
}

function AddAdminForm({ airportId }: { airportId: string }) {
  const [message, setMessage] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const password = String(form.get("password") ?? "");
    const parsed = addAirportAdminSchema.safeParse({
      name: form.get("name"),
      email: form.get("email"),
      password: password === "" ? undefined : password,
    });
    if (!parsed.success) {
      setMessage(parsed.error.issues.map((issue) => issue.message).join("; "));
      return;
    }
    const result = await api<AirportMember>(`/airports/${airportId}/admins`, { method: "POST", body: parsed.data });
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    formElement.reset();
    setMessage(`Added ${result.data.email} as Airport Admin`);
  }

  return (
    <form onSubmit={onSubmit}>
      <input name="name" placeholder="Name" required aria-label="Name" />{" "}
      <input name="email" type="email" placeholder="Email" required aria-label="Email" />{" "}
      <input
        name="password"
        type="password"
        placeholder="Password (new users)"
        aria-label="Password"
        autoComplete="new-password"
      />{" "}
      <button type="submit">Add</button>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
