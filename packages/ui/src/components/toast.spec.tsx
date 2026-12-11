import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider, useToast } from "./toast";

function Trigger() {
  const toast = useToast();
  return (
    <>
      <button type="button" onClick={() => toast.show({ title: "Invoice 0042 issued" })}>Issue</button>
      <button type="button" onClick={() => toast.show({ tone: "error", title: "Could not issue Invoice 0042", description: "No Exchange rate covers 10 Dec 2026." })}>Fail</button>
    </>
  );
}

describe("Toast", () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

  it("announces a result politely and leaves after a few seconds", async () => {
    render(<ToastProvider><Trigger /></ToastProvider>);
    await user().click(screen.getByRole("button", { name: "Issue" }));
    expect(screen.getByRole("status")).toHaveTextContent("Invoice 0042 issued");
    act(() => { vi.advanceTimersByTime(6500); });
    expect(screen.getByRole("status")).not.toHaveTextContent("Invoice 0042 issued");
  });

  it("stays while the pointer or focus is on it", async () => {
    render(<ToastProvider><Trigger /></ToastProvider>);
    const u = user();
    await u.click(screen.getByRole("button", { name: "Issue" }));
    await u.hover(screen.getByText("Invoice 0042 issued"));
    act(() => { vi.advanceTimersByTime(10000); });
    expect(screen.getByRole("status")).toHaveTextContent("Invoice 0042 issued");
  });

  it("keeps an error until it is dismissed", async () => {
    render(<ToastProvider><Trigger /></ToastProvider>);
    const u = user();
    await u.click(screen.getByRole("button", { name: "Fail" }));
    expect(screen.getByRole("alert")).toHaveTextContent("No Exchange rate covers 10 Dec 2026.");
    act(() => { vi.advanceTimersByTime(30000); });
    expect(screen.getByRole("alert")).toHaveTextContent("Could not issue Invoice 0042");
    await u.click(screen.getByRole("button", { name: "Dismiss: Could not issue Invoice 0042" }));
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
  });
});
