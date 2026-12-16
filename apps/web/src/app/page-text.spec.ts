import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { act, createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import type {
  Aircraft, AircraftType, AirportMember, AirportReport, AirportRole, Arrival, BillingBalances,
  CreditNote, DraftInvoice, LiveBoard, MovementHistoryView, MovementSummary, Operator, Stand,
} from "@runwayledger/contracts";
import { ToastProvider } from "@runwayledger/ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import UsersPage from "./admin/users/page";
import RegistryPage from "./airport-registry/page";
import ArrivalsPage from "./arrivals/page";
import InvoicesPage from "./invoices/page";
import MovementsPage from "./movements/page";
import ReportsPage from "./reports/page";

const requireUi = createRequire(new URL("../../../../packages/ui/package.json", import.meta.url));
const { JSDOM } = requireUi("jsdom") as {
  JSDOM: new (html: string, options: { url: string }) => {
    window: Window & typeof globalThis;
  };
};

const access = vi.hoisted(() => ({ role: "finance" as AirportRole, airportId: "fixture" }));
// The pages use Next.js aliases, which the standalone Vitest config does not resolve.
vi.mock("@/lib/api", () => import("../lib/api"));
vi.mock("@/lib/api-status", () => import("../lib/api-status"));
vi.mock("./access-load-error", () => ({
  useAirportAccess: () => ({
    session: { data: { user: { id: "viewer" } } },
    airport: { data: { id: access.airportId, name: "Fixture Airport" } },
    role: { data: { role: access.role } },
    loading: false,
    failed: null,
  }),
  AccessLoadError: () => null,
}));

vi.mock("socket.io-client", () => ({
  io: () => ({ on: vi.fn(), connect: vi.fn(), disconnect: vi.fn(), removeAllListeners: vi.fn() }),
}));

const date = "2026-12-12T09:00:00.000Z";
const prefix = "/airports/fixture";
const text = (field: string) => `<${field}> O'Brien & "Gate 2" ঢাকা`;
const reason = text("credit");
const airport = { timezone: "Asia/Dhaka" };
const movement = {
  movementId: "movement", direction: "arrival", flightNumber: text("movement"), passengers: 12, cargoKg: null,
} as const;
const operator: Operator = {
  id: "operator", name: text("operator"), icaoCode: text("ICAO"), iataCode: text("IATA"),
  billingContact: text("contact"), type: "domestic", billingCurrency: "BDT", retiredAt: null,
};
const invoice: DraftInvoice = {
  id: "invoice", movementId: "movement", happenedAt: date, mtowKg: 20000,
  flightNumber: text("flight"), operatorId: operator.id, operatorName: operator.name, direction: "arrival",
  currency: "BDT", status: "issued", tariffVersionId: "tariff", bdtPerUsd: null, exchangeRateEffectiveDate: null,
  invoiceNumber: 42, issuedAt: date, pricing: { currency: "BDT", lines: [], subtotalMinor: 1000, vatMinor: 0, totalMinor: 1000 },
  manualLines: [{
    id: "line", actorId: "viewer", recordedAt: date, description: text("manual-line"), reason: text("manual-reason"),
    rateMinor: 1000, amountMinor: 1000,
  }],
};
const credit: CreditNote = {
  id: "credit", invoiceId: "invoice", invoiceNumber: 42, creditNoteNumber: 1, currency: "BDT",
  amountMinor: 100, issuedAt: date, reason, lineKeys: [],
};

describe("Airport pages render API text literally", () => {
  let dom: InstanceType<typeof JSDOM>;
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    access.airportId = "fixture";
    dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost:3001" });
    vi.stubGlobal("window", dom.window);
    vi.stubGlobal("self", dom.window);
    vi.stubGlobal("document", dom.window.document);
    vi.stubGlobal("FormData", dom.window.FormData);
    vi.stubGlobal("localStorage", dom.window.localStorage);
    vi.stubGlobal("navigator", dom.window.navigator);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
  });

  async function render(Page: ComponentType, role: AirportRole, responses: Record<string, unknown>) {
    access.role = role;
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      const path = new URL(url).pathname;
      if (init.method === "POST" && path === `${prefix}/invoices/invoice/payments`) return Response.json({});
      if (!(path in responses)) throw new Error(`Unexpected test request ${path}`);
      return Response.json(responses[path]);
    });
    vi.stubGlobal("fetch", fetch);
    await act(async () => root.render(createElement(ToastProvider, { children: createElement(Page) })));
    return fetch;
  }

  function shows(scope: ParentNode, ...expected: string[]) {
    for (const value of expected) {
      expect(scope.textContent).toContain(value);
    }
    expect(container.querySelector("script, img")).toBeNull();
  }

  function table(caption: string): HTMLTableElement {
    const found = [...container.querySelectorAll("table")].find((element) => element.caption?.textContent === caption);
    expect(found, caption).toBeDefined();
    return found!;
  }

  it("renders Invoice details, Credit Notes and Payment inputs", async () => {
    const idempotencyKey = randomUUID();
    dom.window.localStorage.setItem(`runwayledger:payment:${invoice.id}`, idempotencyKey);
    const balances: BillingBalances = {
      invoices: [{ invoiceId: invoice.id, balanceMinor: 900, currency: "BDT" }],
      operators: [{ operatorId: operator.id, operatorName: operator.name, balanceMinor: "900", currency: "BDT" }],
    };
    const fetch = await render(InvoicesPage, "finance", {
      [prefix]: airport,
      [`${prefix}/invoices`]: [invoice],
      [`${prefix}/invoices/balances`]: balances,
      [`${prefix}/invoices/invoice/credit-notes`]: [credit],
    });
    shows(container, operator.name, invoice.flightNumber, text("manual-line"), text("manual-reason"));
    const details = [...container.querySelectorAll("details")].find((item) => item.querySelector("form[aria-label='Record payment']"))!;
    const credits = [...details.querySelectorAll("details")].find((item) => item.querySelector("summary")?.textContent === "Credit Notes")!;
    await act(async () => {
      details.open = true;
      credits.open = true;
      credits.dispatchEvent(new dom.window.Event("toggle"));
    });
    shows(table("Credit Notes for Invoice 42"), reason);

    const payment = details.querySelector<HTMLFormElement>("form[aria-label='Record payment']")!;
    const method = payment.querySelector<HTMLInputElement>("[name=method]")!;
    const reference = payment.querySelector<HTMLInputElement>("[name=reference]")!;
    payment.querySelector<HTMLInputElement>("[name=amount]")!.value = "1";
    method.value = text("method");
    reference.value = text("reference");
    expect([method.value, reference.value]).toEqual([text("method"), text("reference")]);
    await act(async () => payment.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })));
    const submission = fetch.mock.calls.find(([, init]) => init.method === "POST");
    expect(JSON.parse(String(submission?.[1].body))).toEqual({
      amountMinor: 100, method: text("method"), reference: text("reference"), idempotencyKey,
    });
    expect(container.querySelector("script, img")).toBeNull();
  });

  it("renders the selected Movement and correction history", async () => {
    const summary: MovementSummary = { ...movement, latestState: "landed", latestStateAt: date };
    const history: MovementHistoryView = {
      ...movement,
      events: [{
        type: "correction", field: "passengers", oldValue: 11, newValue: 12,
        reason: text("correction"), sequence: 1, actorId: "viewer", occurredAt: date,
      }],
    };
    await render(MovementsPage, "management", {
      [prefix]: airport, [`${prefix}/movements`]: [summary], [`${prefix}/movements/movement/history`]: history,
    });
    shows(container, movement.flightNumber);
    shows(table(`${movement.flightNumber} history`), text("correction"));
  });

  it("renders names, flight numbers and registrations in both clearance queues", async () => {
    const runway = { id: "runway", designator: text("queue-runway") };
    const stand = { id: "stand", designator: text("queue-stand") };
    const arrival: Arrival = {
      id: "arrival", flightNumber: text("arrival-flight"), route: "domestic", passengers: 12, cargoKg: null,
      holdingMinutes: 0, requestedAt: date, priority: false, emergency: false,
      aircraft: { id: "aircraft", registration: text("arrival-registration") }, operator,
      latestEntry: { state: "landing_requested", sequence: 1, actorId: "viewer", occurredAt: date, runway, stand: null, delayReason: null },
    };
    const departure = {
      ...arrival, id: "departure", flightNumber: text("departure-flight"), arrivalId: null, timeOnStandMinutes: null,
      waitingMinutes: 0, aircraft: { id: "second-aircraft", registration: text("departure-registration") },
      latestEntry: { ...arrival.latestEntry, state: "takeoff_requested" as const, stand },
    };
    const board: LiveBoard = { landing: [arrival], takeoff: [departure] };
    await render(ArrivalsPage, "management", { [prefix]: airport, [`${prefix}/live-board`]: board });
    shows(table("Landing clearance queue"), arrival.flightNumber, arrival.aircraft.registration, operator.name, runway.designator);
    shows(table("Take-off clearance queue"), departure.flightNumber, departure.aircraft.registration, operator.name, runway.designator, stand.designator);
  });

  it("renders stands, Operators, and aircraft in the registry", async () => {
    const stand: Stand = { id: "stand", designator: text("stand"), retiredAt: null };
    const type: AircraftType = {
      id: "type", icaoCode: text("type"), category: text("category"), mtowKg: 20000, seats: 20,
    };
    const aircraft: Aircraft = { id: "aircraft", registration: text("registration"), aircraftTypeId: type.id, operatorId: operator.id, retiredAt: null };
    await render(RegistryPage, "airport_admin", {
      [`${prefix}/stands`]: [stand], [`${prefix}/operators`]: [operator], [`${prefix}/aircraft`]: [aircraft], "/aircraft-types": [type],
    });
    shows(table("Stands"), stand.designator);
    shows(table("Operators"), operator.name, operator.icaoCode, operator.iataCode!, operator.billingContact);
    shows(table("Aircraft"), aircraft.registration, operator.name, type.icaoCode);
  });

  it("only offers downloads for the last run and pins today's Airport date", async () => {
    const operatorId = randomUUID();
    const runwayId = randomUUID();
    const day = "2030-01-08";
    const daily = {
      title: "Daily revenue", timezone: "Asia/Dhaka", airportDate: day,
      tables: [{ title: "Daily revenue", columns: ["Airport date", "Net"], rows: [[day, 162.5]] }],
    };
    await render(ReportsPage, "finance", {
      [`${prefix}/reports/revenue/options`]: {
        operators: [{ id: operatorId, name: "Domestic" }], runways: [{ id: runwayId, designator: "17/35" }],
      },
      [`${prefix}/reports/revenue/daily-revenue`]: daily,
    });
    const form = container.querySelector("form")!;
    const downloads = () => [...container.querySelectorAll<HTMLAnchorElement>("[aria-label='Report downloads'] a")]
      .map((link) => new URL(link.href).searchParams);
    async function edit(selector: string, value: string) {
      const field = form.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
      await act(async () => {
        field.value = value;
        field.dispatchEvent(new dom.window.Event(field.tagName === "INPUT" ? "input" : "change", { bubbles: true }));
      });
    }
    for (const [selector, value, original] of [
      ["select", "date-range-revenue", "daily-revenue"],
      ["[name=from]", "2030-01-07", ""],
      ["[name=operatorId]", operatorId, ""],
      ["[name=runwayId]", runwayId, ""],
    ] as const) {
      await edit(selector, value);
      expect(downloads(), selector).toHaveLength(0);
      shows(container, "Filters changed");
      await edit(selector, original);
      expect(downloads().map((params) => params.get("from"))).toEqual([day, day, day]);
    }
    await edit("[name=operatorId]", operatorId);
    await edit("[name=runwayId]", runwayId);
    await act(async () => form.requestSubmit());
    shows(container, "Domestic", "17/35", day, "Asia/Dhaka");
    expect(downloads().map((params) => Object.fromEntries(params))).toEqual(
      ["csv", "xlsx", "pdf"].map((format) => ({ format, from: day, operatorId, runwayId })),
    );
    await edit("select", "date-range-revenue");
    await edit("[name=from]", day);
    await edit("[name=to]", "2030-01-07");
    await act(async () => form.requestSubmit());
    shows(container, "Report not run");
    expect(downloads()).toHaveLength(0);
  });

  it("discards late results and downloads after an Airport switch", async () => {
    const path = "/reports/revenue";
    const daily = { title: "Daily revenue", timezone: "Asia/Dhaka", airportDate: "2030-01-08", tables: [] };
    const options = { operators: [], runways: [] };
    const fetch = await render(ReportsPage, "finance", {
      [`${prefix}${path}/options`]: options,
      [`${prefix}${path}/daily-revenue`]: daily,
      [`/airports/other${path}/options`]: options,
      [`/airports/other${path}/daily-revenue`]: daily,
    });
    let finish!: (response: Response) => void;
    fetch.mockImplementationOnce(() => new Promise<Response>((resolve) => { finish = resolve; }));
    await act(async () => container.querySelector("form")!.requestSubmit());
    expect(container.querySelector("[aria-label='Report downloads']")).toBeNull();
    access.airportId = "other";
    await act(async () => root.render(createElement(ToastProvider, { children: createElement(ReportsPage) })));
    await act(async () => finish(Response.json({ ...daily, title: "Old Airport" })));
    expect(container.textContent).not.toContain("Old Airport");
    const links = container.querySelectorAll<HTMLAnchorElement>("[aria-label='Report downloads'] a");
    expect(links).toHaveLength(3);
    for (const link of links) expect(link.href).toContain("/airports/other/");
  });

  it("renders report headings and cell text", async () => {
    const report: AirportReport = {
      title: text("report"), timezone: "Asia/Dhaka",
      tables: [{ title: text("report-table"), columns: [text("column")], rows: [[text("cell")]] }],
    };
    await render(ReportsPage, "management", {
      [`${prefix}/reports/options`]: { operators: [operator], runways: [] },
      [`${prefix}/reports/live-queue`]: report,
    });
    shows(container, report.title, operator.name);
    shows(table(text("report-table")), text("column"), text("cell"));
  });

  it("renders Airport member names and email addresses", async () => {
    const member: AirportMember = { userId: "member", name: text("member"), email: text("email"), role: "finance" };
    const viewer: AirportMember = { userId: "viewer", name: "Fixture Admin", email: "admin@example.test", role: "airport_admin" };
    await render(UsersPage, "airport_admin", { [`${prefix}/members`]: [viewer, member] });
    shows(table("Airport users"), member.name, member.email);
  });
});
