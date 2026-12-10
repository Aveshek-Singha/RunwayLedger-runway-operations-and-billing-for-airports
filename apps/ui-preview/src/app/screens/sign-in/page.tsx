"use client";

import { useState } from "react";
import { Button, TextField } from "@runwayledger/ui";
import { usePreviewState, useNotSent } from "@/screens/preview-state";
import styles from "@/screens/screens.module.css";

export default function SignInScreen() {
  const preview = usePreviewState();
  const notSent = useNotSent();
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});

  return (
    <>
      <p className={styles.wordmark}>RunwayLedger</p>
      <h1>Sign in</h1>
      <form
        className={styles.form}
        aria-label="Sign in"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const next = {
            email: String(data.get("email") ?? "").includes("@") ? undefined : "Enter the email address you were added with.",
            password: String(data.get("password") ?? "") ? undefined : "Enter your password.",
          };
          setErrors(next);
          if (!next.email && !next.password) notSent("Sign in");
        }}
      >
        <TextField label="Email" name="email" type="email" autoComplete="email" required error={errors.email} />
        <TextField label="Password" name="password" type="password" autoComplete="current-password" required error={errors.password} />
        {preview === "error" && (
          <p role="alert" className={styles.noteAlert}>Invalid email or password.</p>
        )}
        <div className={styles.formActions}>
          <Button type="submit" variant="primary" busy={preview === "loading"}>
            {preview === "loading" ? "Signing in…" : "Sign in"}
          </Button>
        </div>
      </form>
      <p className={styles.muted}>Your Airport Admin adds you and sets your first password.</p>
    </>
  );
}
