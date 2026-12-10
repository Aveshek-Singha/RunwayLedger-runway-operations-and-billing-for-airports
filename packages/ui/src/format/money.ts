import type { BillingCurrency } from "@runwayledger/contracts";

export type Currency = BillingCurrency;

const formatters = new Map<Currency, Intl.NumberFormat>();

function formatter(currency: Currency) {
  let format = formatters.get(currency);
  if (!format) {
    format = new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency,
      currencyDisplay: "code",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    formatters.set(currency, format);
  }
  return format;
}

/** Shows an amount held in minor units (paisa, cents) as `BDT 1,250.50`. */
export function formatMoney(minor: number, currency: Currency): string {
  return formatter(currency).format(minor / 100);
}

export type ParsedMoney = { ok: true; minor: number | null } | { ok: false; message: string };

const AMOUNT = /^(\d+)(?:\.(\d*))?$/;

/** Reads what someone typed into a money field into integer minor units, never through floating point. */
export function parseMoneyInput(text: string): ParsedMoney {
  const cleaned = text.replace(/[\s,]/g, "");
  if (cleaned === "") return { ok: true, minor: null };
  const match = AMOUNT.exec(cleaned);
  if (!match) return { ok: false, message: "Enter an amount such as 1,250.00." };
  const [, whole = "0", fraction = ""] = match;
  if (fraction.length > 2) return { ok: false, message: "Use at most 2 decimal places." };
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(minor)) return { ok: false, message: "Enter a smaller amount." };
  return { ok: true, minor };
}

/** The editable text for an amount in minor units: `1250.50`. */
export function minorToInput(minor: number | null | undefined): string {
  if (minor === null || minor === undefined) return "";
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  return `${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
