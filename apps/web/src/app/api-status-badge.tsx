"use client";

import { useEffect, useState } from "react";
import { apiUrl, statusAfterCheck, type ApiStatus } from "@/lib/api-status";

const RETRY_MS = 5_000;

const LABEL: Record<ApiStatus, string> = {
  checking: "Checking the API…",
  waking: "Waking up the demo… (this can take about a minute)",
  up: "API is up",
};

export function ApiStatusBadge() {
  const [status, setStatus] = useState<ApiStatus>("checking");

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function check() {
      const next = statusAfterCheck(
        await fetch(apiUrl("/health"), { cache: "no-store" }).catch((error: Error) => error),
      );
      if (cancelled) return;
      setStatus(next);
      if (next !== "up") timer = setTimeout(check, RETRY_MS);
    }

    void check();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  return <p role="status">{LABEL[status]}</p>;
}
