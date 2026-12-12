"use client";

import { Button, type Column, ConfirmDialog, DataTable, type DataState, LoadingState, TextField, useToast } from "@runwayledger/ui";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Screen, Section } from "../../screen";
import styles from "../../screen.module.css";
import {
  type Airport,
  type AirportMember,
  addAirportAdminSchema,
  createAirportSchema,
  SUPER_ADMIN_ROLE,
} from "@runwayledger/contracts";
import { api, issueMessages } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { AccessLoadError } from "../../access-load-error";
import { basisPointsToVatPercent, vatPercentToBasisPoints } from "@/lib/vat";

const airportColumns: Column<Airport>[] = [
  { key: "name", header: "Name", rowHeader: true, cell: (airport) => airport.name },
  { key: "icao", header: "ICAO", cell: (airport) => airport.icaoCode },
  { key: "iata", header: "IATA", cell: (airport) => airport.iataCode },
  { key: "timezone", header: "Timezone", cell: (airport) => airport.timezone },
  { key: "currency", header: "Currency", cell: (airport) => airport.baseCurrency },
  { key: "vat", header: "VAT", numeric: true, cell: (airport) => basisPointsToVatPercent(airport.vatRateBasisPoints) },
];

/** Super Admin: create Airports and add each one's first Airport Admin. */
export default function AirportsAdminPage() {
  const lookup = authClient.useSession();
  const { data: session, isPending } = lookup;
  const [state, setState] = useState<DataState<Airport>>({ status: "loading" });
  const [adding, setAdding] = useState<Airport | null>(null);

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const result = await api<Airport[]>("/airports");
      setState(result.ok ? { status: "ready", rows: result.data } : { status: "error", message: result.message });
    } catch {
      setState({ status: "error", message: "Could not load Airports." });
    }
  }, []);

  const isSuperAdmin = session?.user.role === SUPER_ADMIN_ROLE;
  useEffect(() => {
    if (isSuperAdmin) void load();
  }, [isSuperAdmin, load]);

  return (
    <Screen title="Airports">
      {lookup.error ? <AccessLoadError lookup={lookup} /> : isPending ? <LoadingState label="Loading Airport access…" /> : !isSuperAdmin ? (
        <p>Only a Super Admin can manage Airports.</p>
      ) : (
        <>
          <Section title="Airports">
            <DataTable
              caption="Airports"
              rowKey={(airport) => airport.id}
              columns={[
                ...airportColumns,
                {
                  key: "admin",
                  header: "Add Airport Admin",
                  cell: (airport) => (
                    <Button size="small" onClick={() => setAdding(airport)}>
                      Add Airport Admin
                    </Button>
                  ),
                },
              ]}
              state={state}
              empty={{ title: "No Airports yet", description: "Create an Airport, then add its first Airport Admin." }}
              onRetry={load}
            />
          </Section>
          <Section title="Create an Airport">
            <CreateAirportForm onCreated={load} />
          </Section>
          <AddAdminForm airportId={adding?.id} airportName={adding?.name} onClose={() => setAdding(null)} />
        </>
      )}
    </Screen>
  );
}

function CreateAirportForm({ onCreated }: { onCreated: () => Promise<void> }) {
  const toast = useToast();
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
      setError(issueMessages(parsed.error.issues));
      return;
    }
    const result = await api<Airport>("/airports", { method: "POST", body: parsed.data });
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError(null);
    formElement.reset();
    toast.show({ title: `Created ${result.data.name}` });
    await onCreated();
  }

  return (
    <form className={styles.form} onSubmit={onSubmit}>
      <div className={styles.fields}>
        <TextField label="Name" name="name" required />
        <TextField label="ICAO code" name="icaoCode" required maxLength={4} />
        <TextField label="IATA code" name="iataCode" required maxLength={3} />
        <TextField label="Timezone" name="timezone" required defaultValue="Asia/Dhaka" />
        <TextField label="Base currency" name="baseCurrency" required defaultValue="BDT" maxLength={3} />
        <TextField label="VAT rate (%)" name="vat" required defaultValue="15" inputMode="decimal" />
      </div>
      {error && <p role="alert">{error}</p>}
      <div>
        <Button type="submit" variant="primary">Create Airport</Button>
      </div>
    </form>
  );
}

function AddAdminForm({ airportId, airportName, onClose }: { airportId?: string; airportName?: string; onClose: () => void }) {
  const formRef = useRef<HTMLFormElement>(null);
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const toast = useToast();

  function close() {
    setMessage(null);
    formRef.current?.reset();
    onClose();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!airportId || inFlight.current) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const password = String(form.get("password") ?? "");
    const parsed = addAirportAdminSchema.safeParse({
      name: form.get("name"),
      email: form.get("email"),
      password: password === "" ? undefined : password,
    });
    if (!parsed.success) {
      setMessage(issueMessages(parsed.error.issues));
      return;
    }
    inFlight.current = true;
    setPending(true);
    setMessage(null);
    try {
      const result = await api<AirportMember>(`/airports/${airportId}/admins`, { method: "POST", body: parsed.data });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      toast.show({ title: `Added ${result.data.email} as Airport Admin` });
      close();
    } catch {
      setMessage("Could not add the Airport Admin. Try again.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <ConfirmDialog
      open={airportId !== undefined}
      title={`Add an Airport Admin to ${airportName ?? ""}?`}
      confirmLabel="Add"
      busy={pending}
      onConfirm={() => formRef.current?.requestSubmit()}
      onCancel={() => { if (!inFlight.current) close(); }}
      error={message ?? undefined}
    >
      <form ref={formRef} className={styles.form} onSubmit={onSubmit}>
        <TextField label="Name" name="name" placeholder="Name" required aria-label="Name" disabled={pending} />
        <TextField label="Email" name="email" type="email" placeholder="Email" required aria-label="Email" disabled={pending} />
        <TextField
          label="Password"
          name="password"
          type="password"
          placeholder="Password (new users)"
          aria-label="Password"
          autoComplete="new-password"
          disabled={pending}
        />
        <button type="submit" hidden>Add</button>
      </form>
    </ConfirmDialog>
  );
}
