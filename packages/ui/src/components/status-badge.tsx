import { ARRIVAL_STATE_LABELS, DEPARTURE_STATE_LABELS } from "@runwayledger/contracts";
import { cx } from "./cx";
import styles from "./status-badge.module.css";

/** Arrival states, in the order a Movement moves through them. Holding is optional and repeatable. */
export const ARRIVAL_BADGE_LABELS = ARRIVAL_STATE_LABELS;

/** Departure states. Waiting at stand is optional. */
export const DEPARTURE_BADGE_LABELS = DEPARTURE_STATE_LABELS;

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
  departure: { takeoff_requested: "neutral", waiting_at_stand: "attention", cleared_for_takeoff: "live", departed: "quiet" },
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
