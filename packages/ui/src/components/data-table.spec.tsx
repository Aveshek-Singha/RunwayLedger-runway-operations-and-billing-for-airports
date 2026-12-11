import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./button";
import { DataTable, type Column, type DataState } from "./data-table";
import { Pagination } from "./pagination";

type Row = { id: string; flight: string; passengers: number };
const rows: Row[] = [
  { id: "a", flight: "BG 147", passengers: 162 },
  { id: "b", flight: "BS 211", passengers: 74 },
];
const columns: Column<Row>[] = [
  { key: "flight", header: "Flight", cell: (row) => row.flight, rowHeader: true, sortable: true },
  { key: "passengers", header: "Passengers", cell: (row) => row.passengers, numeric: true, sortable: true },
];
const ready: DataState<Row> = { status: "ready", rows };

describe("DataTable", () => {
  it("is a named table with a header row and a row header per row", () => {
    render(<DataTable caption="Open Arrivals" columns={columns} state={ready} rowKey={(row) => row.id} />);
    const table = screen.getByRole("table", { name: "Open Arrivals" });
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Flight", "Passengers"]);
    expect(within(table).getByRole("rowheader", { name: "BG 147" })).toBeInTheDocument();
  });

  it("sorts through a button in the header and says which way", async () => {
    const onSortChange = vi.fn();
    const { rerender } = render(
      <DataTable caption="Open Arrivals" columns={columns} state={ready} rowKey={(row) => row.id} sort={null} onSortChange={onSortChange} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Passengers" }));
    expect(onSortChange).toHaveBeenLastCalledWith({ key: "passengers", direction: "ascending" });

    rerender(
      <DataTable caption="Open Arrivals" columns={columns} state={ready} rowKey={(row) => row.id}
        sort={{ key: "passengers", direction: "ascending" }} onSortChange={onSortChange} />,
    );
    expect(screen.getByRole("columnheader", { name: /Passengers/ })).toHaveAttribute("aria-sort", "ascending");
    expect(screen.getByRole("columnheader", { name: /Flight/ })).toHaveAttribute("aria-sort", "none");
    screen.getByRole("button", { name: /Passengers/ }).focus();
    await userEvent.keyboard("{Enter}");
    expect(onSortChange).toHaveBeenLastCalledWith({ key: "passengers", direction: "descending" });
  });

  it("puts each row's actions in an Actions column", async () => {
    const onClear = vi.fn();
    render(
      <DataTable caption="Open Arrivals" columns={columns} state={ready} rowKey={(row) => row.id}
        rowActions={(row) => <Button size="small" onClick={() => onClear(row.id)}>Clear to land</Button>} />,
    );
    expect(screen.getByRole("columnheader", { name: "Actions" })).toBeInTheDocument();
    const row = screen.getByRole("row", { name: /BS 211/ });
    await userEvent.click(within(row).getByRole("button", { name: "Clear to land" }));
    expect(onClear).toHaveBeenCalledWith("b");
  });

  it("shows a skeleton and announces loading while rows are on their way", () => {
    render(<DataTable caption="Open Arrivals" columns={columns} state={{ status: "loading" }} rowKey={(row) => row.id} />);
    expect(screen.getByRole("table", { name: "Open Arrivals" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Loading Open Arrivals…");
  });

  it("says what is empty and offers the one action that fills it", () => {
    render(
      <DataTable caption="Open Arrivals" columns={columns} state={{ status: "ready", rows: [] }} rowKey={(row) => row.id}
        empty={{ title: "No open Arrivals", description: "Requests appear here as ATC records them.", action: <Button>Request landing</Button> }} />,
    );
    expect(screen.getByText("No open Arrivals")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Request landing" })).toBeInTheDocument();
  });

  it("says what failed and retries on request", async () => {
    const onRetry = vi.fn();
    render(
      <DataTable caption="Open Arrivals" columns={columns} state={{ status: "error", message: "The API did not answer." }}
        rowKey={(row) => row.id} onRetry={onRetry} />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("The API did not answer.");
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe("Pagination", () => {
  it("names the page and moves between pages", async () => {
    const onPageChange = vi.fn();
    render(<Pagination page={2} pageCount={5} onPageChange={onPageChange} />);
    const nav = screen.getByRole("navigation", { name: "Pagination" });
    expect(nav).toHaveTextContent("Page 2 of 5");
    await userEvent.click(within(nav).getByRole("button", { name: "Next page" }));
    expect(onPageChange).toHaveBeenLastCalledWith(3);
    await userEvent.click(within(nav).getByRole("button", { name: "Previous page" }));
    expect(onPageChange).toHaveBeenLastCalledWith(1);
  });

  it("disables the way past the first and last page", () => {
    const { rerender } = render(<Pagination page={1} pageCount={3} onPageChange={() => {}} />);
    expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
    rerender(<Pagination page={3} pageCount={3} onPageChange={() => {}} />);
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
  });
});
