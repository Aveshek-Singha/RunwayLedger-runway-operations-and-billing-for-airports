import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TextField } from "./fields";
import { FilterBar } from "./filter-bar";

describe("FilterBar", () => {
  it("is a named search form that applies with Enter and clears on request", async () => {
    const onApply = vi.fn();
    const onClear = vi.fn();
    render(
      <FilterBar label="Filter Invoices" onApply={onApply} onClear={onClear} activeCount={1}>
        <TextField label="Operator" name="operator" defaultValue="Example Air" />
      </FilterBar>,
    );
    expect(screen.getByRole("search", { name: "Filter Invoices" })).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: "Operator" }), "{Enter}");
    expect(onApply).toHaveBeenCalledTimes(1);
    expect((onApply.mock.calls[0]![0] as FormData).get("operator")).toBe("Example Air");
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(onClear).toHaveBeenCalled();
  });

  it("folds behind a toggle that says how many filters are on", async () => {
    render(
      <FilterBar label="Filter Invoices" onApply={() => {}} onClear={() => {}} activeCount={2}>
        <TextField label="Operator" name="operator" />
      </FilterBar>,
    );
    const toggle = screen.getByRole("button", { name: "Filters (2 on)" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
  });
});
