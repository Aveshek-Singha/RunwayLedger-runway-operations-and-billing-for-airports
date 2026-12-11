"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Button, TextField } from "@runwayledger/ui";
import { authClient } from "@/lib/auth-client";
import styles from "../app-frame.module.css";

export default function SignInPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    const { error: signInError } = await authClient.signIn.email({
      email: String(form.get("email")),
      password: String(form.get("password")),
    });
    setPending(false);
    if (signInError) {
      setError(signInError.message ?? "Sign-in failed");
      return;
    }
    router.push("/");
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
    </>
  );
}
