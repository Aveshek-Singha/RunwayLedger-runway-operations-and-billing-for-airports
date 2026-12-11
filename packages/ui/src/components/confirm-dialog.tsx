"use client";

import { type MouseEvent, type ReactNode, type SyntheticEvent, useEffect, useId, useRef, useState } from "react";
import { Button } from "./button";
import styles from "./confirm-dialog.module.css";
import { TextField } from "./fields";

export type ConfirmDialogProps = {
  open: boolean;
  /** A question naming the thing: `Issue Invoice 0042?` */
  title: string;
  /** What happens and whether it can be undone. */
  children: ReactNode;
  /** The verb of the action: `Issue Invoice`, never `OK`. */
  confirmLabel: string;
  cancelLabel?: string;
  /** `danger` for retiring or reversing; `primary` for issuing. */
  tone?: "primary" | "danger";
  /** For actions that cannot be undone: the person types this name before the action unlocks. */
  confirmText?: string;
  /** The request is running: both actions hold and Escape is ignored. */
  busy?: boolean;
  /** The rule the API said was broken. */
  error?: string;
  onConfirm: () => void;
  onCancel: () => void;
};

/** A native modal dialog: focus stays inside, Escape and the backdrop cancel, Cancel takes first focus. */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "primary",
  confirmText,
  busy = false,
  error,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const typedRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const bodyId = useId();
  const [typed, setTyped] = useState("");

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setTyped("");
      dialog.showModal();
      (confirmText ? typedRef.current : cancelRef.current)?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, confirmText]);

  function cancel(event: SyntheticEvent) {
    event.preventDefault();
    if (!busy) onCancel();
  }

  function backdrop(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget && !busy) onCancel();
  }

  const locked = confirmText !== undefined && typed.trim() !== confirmText;

  return (
    <dialog ref={ref} className={styles.dialog} aria-labelledby={titleId} aria-describedby={bodyId} onCancel={cancel} onClick={backdrop}>
      <div className={styles.inner}>
        <h2 id={titleId} className={styles.title}>{title}</h2>
        <div id={bodyId} className={styles.body}>{children}</div>
        {confirmText !== undefined && (
          <TextField
            ref={typedRef}
            label={`Type ${confirmText} to confirm`}
            autoComplete="off"
            spellCheck={false}
            value={typed}
            disabled={busy}
            onChange={(event) => setTyped(event.target.value)}
          />
        )}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <div className={styles.actions}>
          <Button ref={cancelRef} disabled={busy} onClick={() => onCancel()}>{cancelLabel}</Button>
          <Button variant={tone} busy={busy} disabled={locked} onClick={onConfirm}>{confirmLabel}</Button>
        </div>
      </div>
    </dialog>
  );
}
