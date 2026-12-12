import { describe, expect, it } from "vitest";
import { navLinks } from "./nav-links";

describe("navLinks", () => {
  const cases = [
    { name: "Super Admin", systemRole: "super_admin", activeRole: "", groups: {
      Setup: ["/aircraft-types", "/admin/airports"],
    } },
    { name: "airport_admin", systemRole: "user", activeRole: "airport_admin", groups: {
      Operations: ["/movements"],
      Billing: ["/reports", "/exchange-rates", "/tariffs"],
      Setup: ["/aircraft-types", "/configuration", "/airport-registry", "/admin/users"],
    } },
    { name: "atc", systemRole: "user", activeRole: "atc", groups: {
      Operations: ["/arrivals", "/movements"],
      Billing: ["/reports"],
      Setup: ["/aircraft-types", "/configuration"],
    } },
    { name: "finance", systemRole: "user", activeRole: "finance", groups: {
      Operations: ["/movements"],
      Billing: ["/invoices", "/reports", "/exchange-rates"],
      Setup: ["/aircraft-types", "/configuration"],
    } },
    { name: "management", systemRole: "user", activeRole: "management", groups: {
      Operations: ["/arrivals", "/movements"],
      Billing: ["/reports", "/exchange-rates"],
      Setup: ["/aircraft-types", "/configuration"],
    } },
    { name: "signed in without an Airport role", systemRole: "user", activeRole: "", groups: {
      Setup: ["/aircraft-types"],
    } },
    { name: "signed out", systemRole: null, activeRole: "", groups: {
      Account: ["/sign-in"],
    } },
  ];

  it.each(cases)("keeps the session panel links for $name", ({ systemRole, activeRole, groups }) => {
    const linksByGroup = navLinks("/", systemRole, activeRole).map(({ label, items }) => [
      label,
      items.map(({ href }) => href),
    ]);

    expect(linksByGroup).toEqual(Object.entries(groups));
  });
});
