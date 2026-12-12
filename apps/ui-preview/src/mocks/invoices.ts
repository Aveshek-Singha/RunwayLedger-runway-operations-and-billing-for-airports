import type { BillingCurrency, Operator } from "@runwayledger/contracts";
import { activeAirport } from "./airports";
import { tariffVersion } from "./billing";
import { operators } from "./registry";
import { id } from "./ids";

/*
 * Preview-only shapes. Contracts has no Invoice, Credit Note or Payment types yet (#14 to #18 add them), so these are
 * built from contract parts and kept to the fields those tickets name. Every amount below is computed from the sample
 * Tariff's rules, never typed in.
 */

export type InvoiceLine = {
  id: string;
  chargeType: string;
  basis: string;
  quantity: number;
  unit: string;
  /** The Tariff rate, in the Airport's base currency (BDT) minor units. */
  rateMinor: number;
  /** Quantity times rate, in BDT minor units. */
  amountBdtMinor: number;
  /** The same amount in the Invoice's currency. */
  amountMinor: number;
  manual: { reason: string; addedBy: string } | null;
};

export type InvoiceStatus = "draft" | "issued";

export type Invoice = {
  id: string;
  /** Gap-free per Airport, given at issue; null on a draft. */
  number: string | null;
  status: InvoiceStatus;
  direction: "arrival" | "departure";
  flightNumber: string;
  movementAt: string;
  operator: Pick<Operator, "id" | "name">;
  currency: BillingCurrency;
  tariffFrom: string;
  /** USD only: the rate used. A draft shows the rate in force now; an issued Invoice keeps the rate of its issue date. */
  exchangeRate: { bdtPerUsd: string; effectiveDate: string } | null;
  mtowKg: number;
  registration: string;
  lines: InvoiceLine[];
  vatBps: number;
  subtotalMinor: number;
  vatMinor: number;
  totalMinor: number;
  issuedAt: string | null;
  /** Departures only: the stay that Parking is priced on, or null when no Arrival was recorded. */
  stay: { arrivalFlight: string; arrivedAt: string; hours: number; localNights: number } | null;
};

const RATE = { bdtPerUsd: "120.00", effectiveDate: "2026-12-01" };
const BDT_PER_USD_MINOR = 12000;
const rule = (chargeType: string) => {
  const found = tariffVersion.rules.find((item) => item.chargeType === chargeType);
  if (!found || !("rateMinor" in found) || found.rateMinor === undefined) throw new Error(`No sample rule ${chargeType}`);
  return found.rateMinor;
};

const toCurrency = (bdtMinor: number, currency: BillingCurrency) =>
  currency === "BDT" ? bdtMinor : Math.round((bdtMinor * 100) / BDT_PER_USD_MINOR);

let lineSeq = 1400;
function line(chargeType: string, basis: string, quantity: number, unit: string, currency: BillingCurrency, manual: InvoiceLine["manual"] = null, rateMinor = rule(chargeType)): InvoiceLine {
  const amountBdtMinor = Math.round(quantity * rateMinor);
  return { id: id(lineSeq++), chargeType, basis, quantity, unit, rateMinor, amountBdtMinor, amountMinor: toCurrency(amountBdtMinor, currency), manual };
}

const [exampleAir, sampleCargo, demoCharter] = operators as [Operator, Operator, Operator];
const who = (operator: Operator) => ({ id: operator.id, name: operator.name });

type Draft = Omit<Invoice, "subtotalMinor" | "vatMinor" | "totalMinor" | "vatBps" | "lines" | "exchangeRate" | "tariffFrom"> & {
  lines: (currency: BillingCurrency) => InvoiceLine[];
  tariffFrom?: string;
};

function invoice(draft: Draft): Invoice {
  const lines = draft.lines(draft.currency);
  const subtotalMinor = lines.reduce((sum, item) => sum + item.amountMinor, 0);
  const vatBps = activeAirport.vatRateBasisPoints;
  const vatMinor = Math.round((subtotalMinor * vatBps) / 10000);
  return {
    ...draft,
    tariffFrom: draft.tariffFrom ?? tariffVersion.effectiveFrom,
    exchangeRate: draft.currency === "USD" ? RATE : null,
    lines,
    vatBps,
    subtotalMinor,
    vatMinor,
    totalMinor: subtotalMinor + vatMinor,
  };
}

const landing = (tonnes: number, currency: BillingCurrency) => line("Landing charge", "Per 1,000 kg MTOW", tonnes, "t MTOW", currency);
const passengers = (count: number, currency: BillingCurrency) => line("Passenger charge", "Per passenger", count, "passengers", currency);
const cargo = (kg: number, currency: BillingCurrency) => line("Cargo charge", "Per kg of cargo", kg, "kg", currency);

export const issuedInvoices: Invoice[] = [
  invoice({
    id: id(1501), number: "0038", status: "issued", direction: "arrival", flightNumber: "EX 91", movementAt: "2026-12-07T03:12:00.000Z",
    operator: who(exampleAir), currency: "BDT", mtowKg: 23000, registration: "S2-AAA", issuedAt: "2026-12-08T05:00:00.000Z", stay: null,
    lines: (c) => [landing(23, c), passengers(64, c)],
  }),
  invoice({
    id: id(1502), number: "0039", status: "issued", direction: "departure", flightNumber: "EX 92", movementAt: "2026-12-07T05:12:00.000Z",
    operator: who(exampleAir), currency: "BDT", mtowKg: 23000, registration: "S2-AAA", issuedAt: "2026-12-08T05:05:00.000Z",
    stay: { arrivalFlight: "EX 91", arrivedAt: "2026-12-07T03:12:00.000Z", hours: 2, localNights: 0 },
    lines: (c) => [passengers(60, c), line("Parking charge", "Per hour", 2, "hours", c)],
  }),
  invoice({
    id: id(1503), number: "0040", status: "issued", direction: "arrival", flightNumber: "DM 3", movementAt: "2026-12-08T04:20:00.000Z",
    operator: who(demoCharter), currency: "BDT", mtowKg: 78000, registration: "S2-AAC", issuedAt: "2026-12-09T04:00:00.000Z", stay: null,
    lines: (c) => [landing(78, c), passengers(110, c), line("Holding charge", "Per minute", 9, "minutes", c)],
  }),
  invoice({
    id: id(1504), number: "0041", status: "issued", direction: "arrival", flightNumber: "SCL 18", movementAt: "2026-12-08T08:10:00.000Z",
    operator: who(sampleCargo), currency: "USD", mtowKg: 78000, registration: "S2-AAE", issuedAt: "2026-12-09T04:10:00.000Z", stay: null,
    lines: (c) => [landing(78, c), cargo(12000, c)],
  }),
];

export const draftArrivalInvoices: Invoice[] = [
  invoice({
    id: id(1511), number: null, status: "draft", direction: "arrival", flightNumber: "DM 7", movementAt: "2026-12-10T03:20:00.000Z",
    operator: who(demoCharter), currency: "BDT", mtowKg: 78000, registration: "S2-AAC", issuedAt: null, stay: null,
    lines: (c) => [
      landing(78, c),
      passengers(120, c),
      line("Holding charge", "Per minute", 6, "minutes", c),
      line("Ground power", "Manual line", 1, "item", c, { reason: "Requested by the crew; not in the Tariff.", addedBy: "Sample Finance" }, 150000),
    ],
  }),
  invoice({
    id: id(1512), number: null, status: "draft", direction: "arrival", flightNumber: "EX 95", movementAt: "2026-12-09T03:10:00.000Z",
    operator: who(exampleAir), currency: "BDT", mtowKg: 23000, registration: "S2-AAA", issuedAt: null, stay: null,
    lines: (c) => [landing(23, c), passengers(64, c), line("Holding charge", "Per minute", 5, "minutes", c)],
  }),
  invoice({
    id: id(1513), number: null, status: "draft", direction: "arrival", flightNumber: "SCL 22", movementAt: "2026-12-10T01:40:00.000Z",
    operator: who(sampleCargo), currency: "USD", mtowKg: 78000, registration: "S2-AAB", issuedAt: null, stay: null,
    lines: (c) => [landing(78, c), cargo(6000, c)],
  }),
];

export const draftDepartureInvoices: Invoice[] = [
  invoice({
    id: id(1521), number: null, status: "draft", direction: "departure", flightNumber: "EX 96", movementAt: "2026-12-09T06:10:00.000Z",
    operator: who(exampleAir), currency: "BDT", mtowKg: 23000, registration: "S2-AAA", issuedAt: null,
    stay: { arrivalFlight: "EX 95", arrivedAt: "2026-12-09T03:10:00.000Z", hours: 3, localNights: 0 },
    lines: (c) => [passengers(58, c), line("Parking charge", "Per hour", 3, "hours", c)],
  }),
  invoice({
    id: id(1522), number: null, status: "draft", direction: "departure", flightNumber: "DM 6", movementAt: "2026-12-09T02:00:00.000Z",
    operator: who(demoCharter), currency: "BDT", mtowKg: 78000, registration: "S2-AAC", issuedAt: null,
    stay: { arrivalFlight: "DM 5", arrivedAt: "2026-12-08T15:00:00.000Z", hours: 11, localNights: 1 },
    lines: (c) => [passengers(110, c), line("Parking charge", "Per hour", 11, "hours", c), line("Overnight parking", "Per parking night", 1, "nights", c)],
  }),
  invoice({
    id: id(1523), number: null, status: "draft", direction: "departure", flightNumber: "EX 300", movementAt: "2026-12-09T08:00:00.000Z",
    operator: who(exampleAir), currency: "BDT", mtowKg: 23000, registration: "S2-AAG", issuedAt: null, stay: null,
    lines: (c) => [passengers(40, c)],
  }),
];

export type CreditNote = {
  id: string;
  number: string;
  invoiceId: string;
  invoiceNumber: string;
  currency: BillingCurrency;
  amountMinor: number;
  reason: string;
  issuedAt: string;
};

export const creditNotes: CreditNote[] = [
  {
    id: id(1601), number: "0001", invoiceId: id(1504), invoiceNumber: "0041", currency: "USD", amountMinor: 10000,
    reason: "Cargo weight corrected after the load sheet was re-checked.", issuedAt: "2026-12-10T03:00:00.000Z",
  },
];

export type Payment = { id: string; invoiceId: string; invoiceNumber: string; currency: BillingCurrency; amountMinor: number; receivedOn: string; recordedBy: string };

export const payments: Payment[] = [
  { id: id(1701), invoiceId: id(1501), invoiceNumber: "0038", currency: "BDT", amountMinor: issuedInvoices[0]!.totalMinor, receivedOn: "2026-12-09", recordedBy: "Sample Finance" },
  { id: id(1702), invoiceId: id(1504), invoiceNumber: "0041", currency: "USD", amountMinor: 50000, receivedOn: "2026-12-10", recordedBy: "Sample Finance" },
];

export function creditedOn(invoiceId: string): number {
  return creditNotes.filter((note) => note.invoiceId === invoiceId).reduce((sum, note) => sum + note.amountMinor, 0);
}

export function paidOn(invoiceId: string): number {
  return payments.filter((payment) => payment.invoiceId === invoiceId).reduce((sum, payment) => sum + payment.amountMinor, 0);
}

export function balanceOf(invoice: Invoice): number {
  return invoice.totalMinor - creditedOn(invoice.id) - paidOn(invoice.id);
}

/** An amount in the Invoice's currency, in BDT at that Invoice's own Exchange rate. */
export function inBdt(minor: number, currency: BillingCurrency): number {
  return currency === "BDT" ? minor : Math.round((minor * BDT_PER_USD_MINOR) / 100);
}

export const allInvoices: Invoice[] = [...draftArrivalInvoices, ...draftDepartureInvoices, ...issuedInvoices];
