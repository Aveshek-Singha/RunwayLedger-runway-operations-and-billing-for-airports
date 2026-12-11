export function parseMinor(value: FormDataEntryValue | null): number {
  const price = String(value ?? "").trim();
  const [whole, fraction = ""] = price.split(".");
  return /^\d+(?:\.\d{1,2})?$/.test(price) ? Number(whole + fraction.padEnd(2, "0")) : NaN;
}

export function formatMinor(amount: number | bigint, currency: string): string {
  const value = BigInt(amount);
  const minor = value < 0n ? -value : value;
  return `${currency} ${value < 0n ? "-" : ""}${(minor / 100n).toLocaleString()}.${String(minor % 100n).padStart(2, "0")}`;
}
