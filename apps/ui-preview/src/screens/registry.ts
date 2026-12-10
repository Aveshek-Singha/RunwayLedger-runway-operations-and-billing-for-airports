import type { AirportRole } from "@runwayledger/contracts";

export type PreviewState = "full" | "loading" | "empty" | "error";
export const ALL_STATES: PreviewState[] = ["full", "loading", "empty", "error"];

export type ScreenRole = AirportRole | "super_admin" | "signed_out";

export type ScreenEntry = {
  href: string;
  /** Short enough never to wrap in the sidebar. */
  nav: string;
  /** The screen's title, as its PageHeader shows it. */
  title: string;
  group: "Access" | "Operations" | "Billing" | "Reports" | "Setup";
  /** Who the screen is drawn for; the top bar shows this user. */
  role: ScreenRole;
  /** Who may open it in the web app, in the roles' own names. */
  seenBy: string;
  /** Where its fields and rules come from: the existing page, or the ticket. */
  source: string;
  /** The data states the preview can show; none for a screen that loads nothing. */
  states: PreviewState[];
};

export const SCREENS: ScreenEntry[] = [
  { href: "/screens/sign-in", nav: "Sign in", title: "Sign in", group: "Access", role: "signed_out", seenBy: "Everyone", source: "apps/web/src/app/sign-in", states: ["full", "loading", "error"] },
  { href: "/screens/demo", nav: "Demo entry", title: "Try the RunwayLedger demo", group: "Access", role: "signed_out", seenBy: "Everyone", source: "#21 Seed data and public demo", states: ["full", "loading", "error"] },
  { href: "/screens/home", nav: "Choose Airport", title: "Choose the Airport you work in", group: "Access", role: "atc", seenBy: "Every Airport user", source: "apps/web/src/app (home, Airport switcher)", states: ALL_STATES },
  { href: "/screens/arrivals", nav: "Arrivals", title: "Arrivals", group: "Operations", role: "atc", seenBy: "ATC records; Management views", source: "apps/web/src/app/arrivals; #11 holding", states: ALL_STATES },
  { href: "/screens/departures", nav: "Departures", title: "Departures", group: "Operations", role: "atc", seenBy: "ATC records; Management views", source: "#12 Departures", states: ALL_STATES },
  { href: "/screens/live-board", nav: "Live board", title: "Live clearance board", group: "Operations", role: "management", seenBy: "ATC and Management", source: "#11 Holding queue and live board", states: ALL_STATES },
  { href: "/screens/movement-history", nav: "History", title: "Movement history", group: "Operations", role: "atc", seenBy: "Everyone at the Airport; ATC corrects", source: "#13 Movement corrections and history", states: ALL_STATES },
  { href: "/screens/invoices", nav: "Invoices", title: "Invoices", group: "Billing", role: "finance", seenBy: "Finance", source: "#14 drafts list; #16 issue and list", states: ALL_STATES },
  { href: "/screens/draft-arrival", nav: "Arrival draft", title: "Draft Invoice for DM 7", group: "Billing", role: "finance", seenBy: "Finance changes; others cannot", source: "#14 Draft arrival Invoices", states: ALL_STATES },
  { href: "/screens/draft-departure", nav: "Departure draft", title: "Draft departure Invoices", group: "Billing", role: "finance", seenBy: "Finance", source: "#15 Draft departure Invoices with Parking charges", states: ALL_STATES },
  { href: "/screens/issued-invoice", nav: "Issued Invoice", title: "Invoice 0041", group: "Billing", role: "finance", seenBy: "Finance", source: "#16 Issue Invoices, with PDF", states: ["full", "loading", "error"] },
  { href: "/screens/credit-notes", nav: "Credit Notes", title: "Credit Notes for Invoice 0041", group: "Billing", role: "finance", seenBy: "Finance", source: "#17 Credit Notes", states: ALL_STATES },
  { href: "/screens/payments", nav: "Payments", title: "Payments and balances", group: "Billing", role: "finance", seenBy: "Finance", source: "#18 Payments and balances", states: ALL_STATES },
  { href: "/screens/tariffs", nav: "Tariff versions", title: "Tariff versions", group: "Billing", role: "airport_admin", seenBy: "Airport Admin", source: "apps/web/src/app/tariffs", states: ALL_STATES },
  { href: "/screens/exchange-rates", nav: "Exchange rates", title: "Exchange rates", group: "Billing", role: "finance", seenBy: "Finance adds; Management and Airport Admin view", source: "apps/web/src/app/exchange-rates", states: ALL_STATES },
  { href: "/screens/operations-reports", nav: "Operations", title: "Operations reports", group: "Reports", role: "management", seenBy: "Management, ATC and Airport Admin", source: "#19 Operations reports and export", states: ALL_STATES },
  { href: "/screens/revenue-reports", nav: "Revenue", title: "Revenue reports", group: "Reports", role: "finance", seenBy: "Finance and Management", source: "#20 Revenue reports", states: ALL_STATES },
  { href: "/screens/airports", nav: "Airports", title: "Airports", group: "Setup", role: "super_admin", seenBy: "Super Admin", source: "apps/web/src/app/admin/airports", states: ALL_STATES },
  { href: "/screens/users", nav: "Users and roles", title: "Airport users", group: "Setup", role: "airport_admin", seenBy: "Airport Admin", source: "apps/web/src/app/admin/users", states: ALL_STATES },
  { href: "/screens/configuration", nav: "Runways", title: "Runways and operating hours", group: "Setup", role: "airport_admin", seenBy: "Airport Admin changes; every role views", source: "apps/web/src/app/configuration", states: ALL_STATES },
  { href: "/screens/registry", nav: "Stands, fleet", title: "Stands, Operators and aircraft", group: "Setup", role: "airport_admin", seenBy: "Airport Admin", source: "apps/web/src/app/airport-registry", states: ALL_STATES },
  { href: "/screens/aircraft-types", nav: "Aircraft types", title: "Aircraft type catalogue", group: "Setup", role: "super_admin", seenBy: "Every signed-in user; Super Admin edits", source: "apps/web/src/app/aircraft-types", states: ALL_STATES },
];

export const GROUP_ORDER: ScreenEntry["group"][] = ["Access", "Operations", "Billing", "Reports", "Setup"];

export function screenFor(pathname: string): ScreenEntry | undefined {
  return SCREENS.find((screen) => screen.href === pathname);
}

/** The sample user the top bar shows for each role. */
export const SAMPLE_USERS: Record<Exclude<ScreenRole, "signed_out">, { name: string; roleLabel: string }> = {
  airport_admin: { name: "Sample Admin", roleLabel: "Airport Admin" },
  atc: { name: "Sample Controller", roleLabel: "ATC" },
  finance: { name: "Sample Finance", roleLabel: "Finance" },
  management: { name: "Sample Manager", roleLabel: "Management" },
  super_admin: { name: "Sample Super Admin", roleLabel: "Super Admin" },
};
