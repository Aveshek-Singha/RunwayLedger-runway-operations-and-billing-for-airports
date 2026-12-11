"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { cx } from "./cx";
import styles from "./toast.module.css";

export type ToastTone = "status" | "error";
export type ToastInput = { tone?: ToastTone; title: string; description?: string };
type Toast = Required<Pick<ToastInput, "tone" | "title">> & { id: number; description?: string };

type ToastApi = { show: (toast: ToastInput) => number; dismiss: (id: number) => void };

const ToastContext = createContext<ToastApi | null>(null);

/** Status toasts leave after this long, unless the pointer or focus is on them. Errors stay. */
export const TOAST_DURATION_MS = 6000;

/**
 * Results the screen does not already show: a step recorded on another tab, a failed background save.
 * Never for an effect the user can already see.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((toast) => toast.id !== id)), []);
  const show = useCallback((input: ToastInput) => {
    const id = nextId.current++;
    setToasts((list) => [...list, { id, tone: input.tone ?? "status", title: input.title, description: input.description }]);
    return id;
  }, []);
  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  const byTone = (tone: ToastTone) =>
    toasts.filter((toast) => toast.tone === tone).map((toast) => <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <section aria-label="Notifications" className={styles.region}>
        <div role="status" aria-live="polite" className={styles.stack}>{byTone("status")}</div>
        <div role="alert" className={styles.stack}>{byTone("error")}</div>
      </section>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (toast.tone === "error" || held) return;
    const timer = setTimeout(() => onDismiss(toast.id), TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [toast, held, onDismiss]);

  return (
    <div
      className={cx(styles.toast, toast.tone === "error" && styles.error)}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <div>
        <p className={styles.title}>{toast.title}</p>
        {toast.description && <p className={styles.description}>{toast.description}</p>}
      </div>
      <button type="button" className={styles.dismiss} aria-label={`Dismiss: ${toast.title}`} onClick={() => onDismiss(toast.id)}>
        Dismiss
      </button>
    </div>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast needs a ToastProvider above it");
  return api;
}
