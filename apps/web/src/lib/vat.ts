/**
 * Turns a VAT percentage typed into a form ("15", "7.5") into the basis points the API stores
 * (1500, 750). Returns null for anything that is not a percentage with at most two decimals.
 */
export function vatPercentToBasisPoints(percent: string): number | null {
  const match = /^\s*(\d{1,3})(?:\.(\d{1,2}))?\s*$/.exec(percent);
  if (!match) return null;
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(2, "0"));
  const basisPoints = whole * 100 + fraction;
  return basisPoints <= 10_000 ? basisPoints : null;
}

export function basisPointsToVatPercent(basisPoints: number): string {
  return `${(basisPoints / 100).toFixed(2).replace(/\.?0+$/, "")}%`;
}
