import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { AppShell } from "./app-shell";

const navigation = [
  { label: "Operations", items: [{ label: "Arrivals", href: "/arrivals", current: true }, { label: "Departures", href: "/departures" }] },
  { label: "Billing", items: [{ label: "Invoices", href: "/invoices" }] },
];

function renderShell() {
  return render(
    <AppShell navigation={navigation} airportSwitcher={<span>DAC switcher</span>} user={<span>Signed-in user</span>}>
      <h1>Arrivals</h1>
    </AppShell>,
  );
}

describe("AppShell", () => {
  it("offers a skip link to the main content first", async () => {
    renderShell();
    await userEvent.tab();
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveFocus();
    expect(screen.getByRole("main")).toHaveAttribute("id", screen.getByRole("link", { name: "Skip to content" }).getAttribute("href")!.slice(1));
  });

  it("marks the current page in the navigation", () => {
    renderShell();
    expect(screen.getByRole("link", { name: "Arrivals" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Invoices" })).not.toHaveAttribute("aria-current");
  });

  it("holds the Airport switcher and the signed-in user in the top bar", () => {
    renderShell();
    const banner = screen.getByRole("banner");
    expect(banner).toHaveTextContent("DAC switcher");
    expect(banner).toHaveTextContent("Signed-in user");
  });

  it("opens and closes the menu on small screens, returning focus on Escape", async () => {
    renderShell();
    const menu = screen.getByRole("button", { name: "Menu" });
    expect(menu).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(menu);
    expect(menu).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("navigation", { name: "Main" })).toHaveAttribute("data-open", "true");
    screen.getByRole("link", { name: "Departures" }).focus();
    await userEvent.keyboard("{Escape}");
    expect(menu).toHaveAttribute("aria-expanded", "false");
    expect(menu).toHaveFocus();
  });
});
