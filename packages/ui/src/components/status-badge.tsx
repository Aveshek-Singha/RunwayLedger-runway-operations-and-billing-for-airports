import { ARRIVAL_STATE_LABELS } from "@runwayledger/contracts";
import { cx } from "./cx";
import styles from "./status-badge.module.css";

/** Arrival states, in the order a Movement moves through them (spec #1). Holding is optional and repeatable. */
export const ARRIVAL_BADGE_LABELS = {
  landing_requested: ARRIVAL_STATE_LABELS.landing_requested,
  holding: "Holding",
  cleared_to_land: ARRIVAL_STATE_LABELS.cleared_to_land,
  landed: ARRIVAL_STATE_LABELS.landed,
  on_stand: ARRIVAL_STATE_LABELS.on_stand,
} as const;

/** Departure states (spec #1). Waiting at stand is optional. */
export const DEPARTURE_BADGE_LABELS = {
  take_off_requested: "Take-off requested",
  waiting_at_stand: "Waiting at stand",
  cleared_for_take_off: "Cleared for take-off",
  departed: "Departed",
} as const;

/** An Invoice is a draft Finance can change until it is issued; an issued Invoice never changes. */
export const INVOICE_BADGE_LABELS = {
  draft: "Draft",
  issued: "Issued",
} as const;

export type BadgeTone = "neutral" | "attention" | "live" | "settled" | "quiet";

type Labels = {
  arrival: typeof ARRIVAL_BADGE_LABELS;
  departure: typeof DEPARTURE_BADGE_LABELS;
  invoice: typeof INVOICE_BADGE_LABELS;
};

const LABELS: Labels = { arrival: ARRIVAL_BADGE_LABELS, departure: DEPARTURE_BADGE_LABELS, invoice: INVOICE_BADGE_LABELS };

/**
 * Tone follows what the state asks of the reader: waiting asks for attention (amber), cleared is live (cobalt),
 * done is settled (ink), finished and off the board is quiet (dashed). The label always carries the meaning.
 */
const TONES: { [K in keyof Labels]: Record<keyof Labels[K], BadgeTone> } = {
  arrival: { landing_requested: "neutral", holding: "attention", cleared_to_land: "live", landed: "settled", on_stand: "quiet" },
  departure: { take_off_requested: "neutral", waiting_at_stand: "attention", cleared_for_take_off: "live", departed: "quiet" },
  invoice: { draft: "neutral", issued: "settled" },
};

export type StatusBadgeProps =
  | { kind: "arrival"; state: keyof Labels["arrival"] }
  | { kind: "departure"; state: keyof Labels["departure"] }
  | { kind: "invoice"; state: keyof Labels["invoice"] };

export function StatusBadge(props: StatusBadgeProps) {
  const label = (LABELS[props.kind] as Record<string, string>)[props.state];
  const tone = (TONES[props.kind] as Record<string, BadgeTone>)[props.state] ?? "neutral";
  return <span className={cx(styles.badge, tone !== "neutral" && styles[tone])}>{label}</span>;
}
