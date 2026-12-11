"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Button, TextField } from "@runwayledger/ui";
import type { AirportRole } from "@runwayledger/contracts";
import { api } from "@/lib/api";
import { ApiStatusBadge } from "../api-status-badge";
import { authClient } from "@/lib/auth-client";
import styles from "../app-frame.module.css";

type DemoAirport = { iataCode: string; name: string; roles: { role: AirportRole; email: string }[] };
const roleLabels: Record<AirportRole, string> = {
  airport_admin: "Airport Admin", atc: "ATC", finance: "Finance", management: "Management",
};
const demoPassword = process.env.NEXT_PUBLIC_DEMO_PASSWORD;

export default function SignInPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const [demo, setDemo] = useState<DemoAirport[]>();
  const [demoError, setDemoError] = useState("");
  const [loadingDemo, setLoadingDemo] = useState(false);

  async function loadDemo() {
    setLoadingDemo(true);
    setDemoError("");
    try {
      const result = await api<{ airports: DemoAirport[] }>("/demo");
      if (!result.ok) throw new Error(result.message);
      setDemo(result.data.airports);
    } catch (error) {
      setDemoError(error instanceof Error ? error.message : "Could not load demo accounts.");
    } finally {
      setLoadingDemo(false);
    }
  }

  async function signIn(email: string, password: string) {
    setPending(true);
    setError(null);
    try {
      const { error: signInError } = await authClient.signIn.email({ email, password });
      if (signInError) {
        setError(signInError.message ?? "Sign-in failed");
        return;
      }
      router.push("/");
    } catch {
      setError("Could not reach the API. Try again when it is available.");
    } finally {
      setPending(false);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void signIn(String(form.get("email")), String(form.get("password")));
  }

  return (
    <>
      <h1>Sign in to RunwayLedger</h1>
      <form className={styles.signInForm} onSubmit={onSubmit}>
        <TextField label="Email" name="email" type="email" autoComplete="email" required />
        <TextField label="Password" name="password" type="password" autoComplete="current-password" required />
        {error && <p role="alert" className={styles.signInError}>{error}</p>}
        <div>
          <Button type="submit" variant="primary" busy={pending} disabled={pending}>
            {pending ? "Signing in…" : "Sign in"}
          </Button>
        </div>
      </form>
      {demoPassword && <section aria-label="Public demo">
        <h2>Public demo</h2>
        <ApiStatusBadge />
        <button type="button" disabled={loadingDemo} onClick={loadDemo}>
          {loadingDemo ? "Loading demo accounts…" : "Show demo accounts"}
        </button>
        {demoError && <p role="alert">{demoError}</p>}
        {demo?.length === 0 && <p>No demo Airports are available.</p>}
        {demo?.map(({ iataCode, name, roles }) => <fieldset key={iataCode} disabled={pending}>
          <legend>{name} ({iataCode})</legend>
          {roles.map(({ role, email }) => <button key={role} type="button" onClick={() => void signIn(email, demoPassword)}>
            {roleLabels[role]}
          </button>)}
        </fieldset>)}
      </section>}
    </>
  );
}
