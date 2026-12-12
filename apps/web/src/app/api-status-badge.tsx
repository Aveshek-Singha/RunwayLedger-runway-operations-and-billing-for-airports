"use client";

import { useEffect, useState } from "react";
import { apiUrl, statusAfterCheck, type ApiStatus } from "@/lib/api-status";

const RETRY_MS = 5_000;
const WAKE_NOTICE_MS = 2_000;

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
    const wakeNotice = setTimeout(() => setStatus("waking"), WAKE_NOTICE_MS);

    async function check() {
      const next = statusAfterCheck(
        await fetch(apiUrl("/health"), { cache: "no-store" }).catch((error: Error) => error),
      );
      clearTimeout(wakeNotice);
      if (cancelled) return;
      setStatus(next);
      if (next !== "up") timer = setTimeout(check, RETRY_MS);
    }

    void check();
    return () => {
      cancelled = true;
      clearTimeout(wakeNotice);
      clearTimeout(timer);
    };
  }, []);

  return <p role="status">{LABEL[status]}</p>;
}
