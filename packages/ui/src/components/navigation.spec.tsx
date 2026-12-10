import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AirportSwitcher } from "./airport-switcher";
import { Breadcrumbs } from "./breadcrumbs";
import { StatusBadge } from "./status-badge";

describe("Breadcrumbs", () => {
  it("is a named trail whose last item is the current page", () => {
    render(<Breadcrumbs items={[{ label: "Billing", href: "/invoices" }, { label: "Invoice 0042" }]} />);
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Billing" })).toHaveAttribute("href", "/invoices");
    expect(screen.getByText("Invoice 0042")).toHaveAttribute("aria-current", "page");
  });
});

describe("StatusBadge", () => {
  it("names Movement and Invoice states in the glossary's words", () => {
    render(
      <>
        <StatusBadge kind="arrival" state="cleared_to_land" />
        <StatusBadge kind="departure" state="waiting_at_stand" />
        <StatusBadge kind="invoice" state="issued" />
      </>,
    );
    expect(screen.getByText("Cleared to land")).toBeInTheDocument();
    expect(screen.getByText("Waiting at stand")).toBeInTheDocument();
    expect(screen.getByText("Issued")).toBeInTheDocument();
  });
});

describe("AirportSwitcher", () => {
  const airports = [
    { id: "dac", name: "Hazrat Shahjalal International", iataCode: "DAC" },
    { id: "cxb", name: "Cox's Bazar", iataCode: "CXB" },
  ];

  it("switches the Airport the user works in", async () => {
    const onChange = vi.fn();
    render(<AirportSwitcher state={{ status: "ready", airports }} activeId="dac" onChange={onChange} />);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Working in" }), "cxb");
    expect(onChange).toHaveBeenCalledWith("cxb");
  });

  it("says so while loading and when the user has no Airport", () => {
    const { rerender } = render(<AirportSwitcher state={{ status: "loading" }} activeId={null} onChange={() => {}} />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading your Airports…");
    rerender(<AirportSwitcher state={{ status: "ready", airports: [] }} activeId={null} onChange={() => {}} />);
    expect(screen.getByText("You are not a member of any Airport yet.")).toBeInTheDocument();
  });
});
