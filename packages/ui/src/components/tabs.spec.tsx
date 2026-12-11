import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Tabs } from "./tabs";

const tabs = [
  { id: "draft", label: "Draft", content: <p>Draft Invoices</p> },
  { id: "issued", label: "Issued", content: <p>Issued Invoices</p> },
  { id: "credit", label: "Credit Notes", content: <p>Credit Notes list</p>, disabled: true },
  { id: "all", label: "All", content: <p>Every Invoice</p> },
];

function Harness() {
  const [value, setValue] = useState("draft");
  return <Tabs label="Invoice status" tabs={tabs} value={value} onChange={setValue} />;
}

describe("Tabs", () => {
  it("shows the chosen tab's panel, named by its tab", () => {
    render(<Harness />);
    expect(screen.getByRole("tab", { name: "Draft" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: "Draft" })).toHaveTextContent("Draft Invoices");
    expect(screen.queryByText("Issued Invoices")).not.toBeInTheDocument();
  });

  it("takes one tab stop and moves with the arrow keys, skipping disabled tabs", async () => {
    render(<Harness />);
    await userEvent.tab();
    expect(screen.getByRole("tab", { name: "Draft" })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Issued" })).toHaveFocus();
    expect(screen.getByRole("tabpanel", { name: "Issued" })).toHaveTextContent("Issued Invoices");
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "All" })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Draft" })).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(screen.getByRole("tab", { name: "All" })).toHaveFocus();
  });

  it("jumps to the first and last tab with Home and End", async () => {
    render(<Harness />);
    await userEvent.tab();
    await userEvent.keyboard("{End}");
    expect(screen.getByRole("tab", { name: "All" })).toHaveFocus();
    await userEvent.keyboard("{Home}");
    expect(screen.getByRole("tab", { name: "Draft" })).toHaveFocus();
  });

  it("moves from the tab into its panel with Tab", async () => {
    render(<Harness />);
    await userEvent.tab();
    await userEvent.tab();
    expect(screen.getByRole("tabpanel", { name: "Draft" })).toHaveFocus();
  });

  it("will not select a disabled tab", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("tab", { name: "Credit Notes" }));
    expect(screen.getByRole("tab", { name: "Draft" })).toHaveAttribute("aria-selected", "true");
  });
});
