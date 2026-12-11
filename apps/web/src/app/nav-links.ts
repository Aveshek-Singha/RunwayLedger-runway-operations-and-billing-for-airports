import { AIRPORT_ADMIN_ROLE, isAirportRole, LIVE_BOARD_ROLES, SUPER_ADMIN_ROLE } from "@runwayledger/contracts";
import type { NavGroup } from "@runwayledger/ui";

export function navLinks(pathname: string, systemRole: string | null, activeRole = ""): NavGroup[] {
  const groups: NavGroup[] = [];
  if (systemRole === null) {
    return [{ label: "Account", items: [{ href: "/sign-in", label: "Sign in" }] }];
  }

  const setup = [{ href: "/aircraft-types", label: "Aircraft types" }];
  if (systemRole === SUPER_ADMIN_ROLE) {
    setup.push({ href: "/admin/airports", label: "Manage Airports" });
  } else {
    if (LIVE_BOARD_ROLES.some((role) => role === activeRole)) {
      groups.push({ label: "Operations", items: [{ href: "/arrivals", label: "Live board" }] });
    }
    const billing: NavGroup["items"] = [];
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
