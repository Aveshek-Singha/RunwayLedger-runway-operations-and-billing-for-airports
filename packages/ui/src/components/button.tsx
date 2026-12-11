import type { ButtonHTMLAttributes, MouseEvent, Ref } from "react";
import styles from "./button.module.css";
import { cx } from "./cx";

export type ButtonVariant = "primary" | "secondary" | "danger" | "quiet";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** `primary` is the screen's one main action; `danger` confirms something that cannot be undone. */
  variant?: ButtonVariant;
  /** `small` for row actions inside dense tables. */
  size?: "default" | "small";
  /** A request is running: the label stays, a spinner joins it and presses are ignored. */
  busy?: boolean;
  ref?: Ref<HTMLButtonElement>;
};

export function Button({ variant = "secondary", size = "default", busy = false, type = "button", className, onClick, children, ...rest }: ButtonProps) {
  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    if (busy) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  }

  return (
    <button
      {...rest}
      type={type}
      className={cx(styles.button, variant !== "secondary" && styles[variant], size === "small" && styles.small, className)}
      aria-busy={busy || undefined}
      aria-disabled={busy || rest["aria-disabled"] || undefined}
      onClick={handleClick}
    >
      {busy && <span className={cx(styles.spinner, "keep-motion")} aria-hidden="true" />}
      {children}
    </button>
  );
}
