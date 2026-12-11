export function parseMinor(value: FormDataEntryValue | null): number {
  const price = String(value ?? "").trim();
  const [whole, fraction = ""] = price.split(".");
  return /^\d+(?:\.\d{1,2})?$/.test(price) ? Number(whole + fraction.padEnd(2, "0")) : NaN;
}

export function formatMinor(amount: number, currency: string): string {
  const minor = BigInt(Math.abs(amount));
  return `${currency} ${amount < 0 ? "-" : ""}${(minor / 100n).toLocaleString()}.${String(minor % 100n).padStart(2, "0")}`;
}
