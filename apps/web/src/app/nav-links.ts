import {
  AIRPORT_ADMIN_ROLE, isAirportRole, LIVE_BOARD_ROLES, OPERATIONS_REPORT_ROLES, REVENUE_REPORT_ROLES, SUPER_ADMIN_ROLE,
} from "@runwayledger/contracts";
import type { NavGroup } from "@runwayledger/ui";

export const airportRoleLabels: Record<string, string> = {
  airport_admin: "Airport Admin",
  atc: "ATC",
  finance: "Finance",
  management: "Management",
};

export function navLinks(pathname: string, systemRole: string | null, activeRole = ""): NavGroup[] {
  const groups: NavGroup[] = [];
  if (systemRole === null) {
    return [{ label: "Account", items: [{ href: "/sign-in", label: "Sign in" }] }];
  }

  const setup = [{ href: "/aircraft-types", label: "Aircraft types" }];
  if (systemRole === SUPER_ADMIN_ROLE) {
    setup.push({ href: "/admin/airports", label: "Manage Airports" });
  } else {
    const operations: NavGroup["items"] = [];
    if (LIVE_BOARD_ROLES.some((role) => role === activeRole)) {
      operations.push({ href: "/arrivals", label: "Live board" });
    }
    if (isAirportRole(activeRole)) operations.push({ href: "/movements", label: "Movement history" });
    if (operations.length) groups.push({ label: "Operations", items: operations });

    const billing: NavGroup["items"] = [];
    if (activeRole === "finance") billing.push({ href: "/invoices", label: "Invoices" });
    if ([...OPERATIONS_REPORT_ROLES, ...REVENUE_REPORT_ROLES].some((role) => role === activeRole)) {
      billing.push({ href: "/reports", label: "Reports" });
    }
    if (isAirportRole(activeRole) && activeRole !== "atc") {
      billing.push({ href: "/exchange-rates", label: "Exchange rates" });
    }
    if (activeRole) setup.push({ href: "/configuration", label: "Runways" });
    if (activeRole === AIRPORT_ADMIN_ROLE) {
      billing.push({ href: "/tariffs", label: "Tariff versions" });
      setup.push(
        { href: "/airport-registry", label: "Stands, fleet" },
        { href: "/admin/users", label: "Users and roles" },
      );
    }
    if (billing.length) groups.push({ label: "Billing", items: billing });
  }
  groups.push({ label: "Setup", items: setup });
  return groups.map(({ label, items }) => ({
    label,
    items: items.map((item) => ({ ...item, current: item.href === pathname })),
  }));
}
