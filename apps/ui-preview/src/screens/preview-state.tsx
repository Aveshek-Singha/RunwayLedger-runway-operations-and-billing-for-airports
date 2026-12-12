"use client";

import { usePathname } from "next/navigation";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { Button, type DataState, useToast } from "@runwayledger/ui";
import { type PreviewState, screenFor } from "./registry";
import styles from "./screens.module.css";

const LABELS: Record<PreviewState, string> = { full: "Full", loading: "Loading", empty: "Empty", error: "Error" };

export function usePreviewQuery<Key extends string>(defaults: Record<Key, string>) {
  const pathname = usePathname();
  const [values, setValues] = useState(defaults);

  useEffect(() => {
    function read() {
      const params = new URLSearchParams(window.location.search);
      const next = { ...defaults };
      for (const key of Object.keys(defaults) as Key[]) next[key] = params.get(key) ?? defaults[key];
      setValues(next);
    }
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, [defaults, pathname]);

  function apply(next: Record<Key, string>) {
    const url = new URL(window.location.href);
    for (const key of Object.keys(defaults) as Key[]) {
      if (next[key] === defaults[key]) url.searchParams.delete(key);
      else url.searchParams.set(key, next[key]);
    }
    window.history.replaceState(window.history.state, "", url);
    setValues(next);
  }

  return [values, apply] as const;
}

type PreviewApi = { state: PreviewState; setState: (state: PreviewState) => void };
const PreviewContext = createContext<PreviewApi>({ state: "full", setState: () => {} });

function readState(): PreviewState {
  const value = new URLSearchParams(window.location.search).get("state");
  return value === "loading" || value === "empty" || value === "error" ? value : "full";
}

/** Holds the data state the preview shows. It lives in `?state=`, so a link reproduces the view. */
export function PreviewStateProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [state, setLocal] = useState<PreviewState>("full");

  useEffect(() => {
    setLocal(readState());
  }, [pathname]);

  const setState = useCallback((next: PreviewState) => {
    setLocal(next);
    const url = new URL(window.location.href);
    if (next === "full") url.searchParams.delete("state");
    else url.searchParams.set("state", next);
    window.history.replaceState(window.history.state, "", url);
  }, []);

  return <PreviewContext.Provider value={{ state, setState }}>{children}</PreviewContext.Provider>;
}

export function usePreviewState(): PreviewState {
  return useContext(PreviewContext).state;
}

const LOAD_ERROR = "The API did not answer. Check your connection, then retry.";

/** The DataState a region shows for the chosen preview state. */
export function useRows<Row>(rows: Row[]): DataState<Row> {
  const state = usePreviewState();
  if (state === "loading") return { status: "loading" };
  if (state === "error") return { status: "error", message: LOAD_ERROR };
  return { status: "ready", rows: state === "empty" ? [] : rows };
}

/** A retry in the preview only says what the web app would do. */
export function useRetry() {
  const { setState } = useContext(PreviewContext);
  return () => setState("full");
}

/** Every form in the preview stops here: nothing is sent, and the screen says so. */
export function useNotSent() {
  const toast = useToast();
  return (what: string) =>
    toast.show({ title: `${what}: not sent`, description: "The preview has no API. The web app sends this request." });
}

/** Preview tooling, set apart from the screen: chooses which data state the screen shows. */
export function PreviewStrip({ pathname }: { pathname: string }) {
  const { state, setState } = useContext(PreviewContext);
  const screen = screenFor(pathname);
  if (!screen || screen.states.length === 0) return null;
  return (
    <div className={styles.strip}>
      <p className={styles.stripText}>
        Preview of <span className={styles.stripSource}>{screen.source}</span>, for {screen.seenBy}.
      </p>
      <div role="group" aria-label="Data state shown" className={styles.stripButtons}>
        {screen.states.map((option) => (
          <Button key={option} size="small" aria-pressed={option === state} onClick={() => setState(option)}>
            {LABELS[option]}
          </Button>
        ))}
      </div>
    </div>
  );
}
