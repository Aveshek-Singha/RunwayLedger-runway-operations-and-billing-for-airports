"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Button, EmptyState, ErrorState, LoadingState, TextField } from "@runwayledger/ui";
import type { AirportRole } from "@runwayledger/contracts";
import { api } from "@/lib/api";
import { ApiStatusBadge } from "../api-status-badge";
import { authClient } from "@/lib/auth-client";
import styles from "../app-frame.module.css";
import { airportRoleLabels } from "../nav-links";
import { Section } from "../screen";

type DemoAirport = { iataCode: string; name: string; roles: { role: AirportRole; email: string }[] };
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
      <form className={styles.signInForm} aria-label="Sign in" onSubmit={onSubmit}>
        <TextField label="Email" name="email" type="email" autoComplete="email" required />
        <TextField label="Password" name="password" type="password" autoComplete="current-password" required />
        {error && <p role="alert" className={styles.signInError}>{error}</p>}
        <div>
          <Button type="submit" variant="primary" busy={pending} disabled={pending}>
            {pending ? "Signing in…" : "Sign in"}
          </Button>
        </div>
      </form>
      {demoPassword && (
        <Section title="Public demo" id="public-demo" description="Choose a sample Airport and a role to try RunwayLedger.">
          <ApiStatusBadge />
          {demoError ? (
            <ErrorState title="Could not load demo accounts" message={demoError} onRetry={() => void loadDemo()} />
          ) : (
            <div>
              <Button type="button" busy={loadingDemo} disabled={loadingDemo} onClick={loadDemo}>
                {loadingDemo ? "Loading demo accounts…" : "Show demo accounts"}
              </Button>
            </div>
          )}
          {loadingDemo && <LoadingState label="Loading demo accounts…" lines={2} />}
          {!loadingDemo && !demoError && demo?.length === 0 && <EmptyState title="No demo Airports are available." />}
          {demo?.map(({ iataCode, name, roles }) => (
            <fieldset key={iataCode} className={styles.demoAirport} disabled={pending}>
              <legend>{name} ({iataCode})</legend>
              <div className={styles.demoRoles}>
                {roles.map(({ role, email }) => (
                  <Button key={role} type="button" onClick={() => void signIn(email, demoPassword)}>
                    {airportRoleLabels[role]}
                  </Button>
                ))}
              </div>
            </fieldset>
          ))}
        </Section>
      )}
    </>
  );
}
