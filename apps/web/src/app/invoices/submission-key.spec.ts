import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoiceSubmissionKey } from "./submission-key";

beforeEach(() => {
  const entries = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
  });
  vi.stubGlobal("navigator", {});
});

afterEach(() => vi.unstubAllGlobals());

describe("invoiceSubmissionKey", () => {
  it.each(["payment", "credit-note"] as const)("shares the current %s key across calls", async (kind) => {
    const [first, second] = await Promise.all([invoiceSubmissionKey(kind, "invoice"), invoiceSubmissionKey(kind, "invoice")]);
    expect(second).toBe(first);
    expect(await invoiceSubmissionKey(kind, "different-invoice")).not.toBe(first);
  });

  it.each(["payment", "credit-note"] as const)("starts a separate %s with a fresh key", async (kind) => {
    const first = await invoiceSubmissionKey(kind, "invoice");
    const next = await invoiceSubmissionKey(kind, "invoice", true);
    expect(next).not.toBe(first);
    expect(await invoiceSubmissionKey(kind, "invoice")).toBe(next);
  });

  it.each(["payment", "credit-note"] as const)("advances the stored %s key on success and preserves it during late replays", async (kind) => {
    const submitted = await invoiceSubmissionKey(kind, "invoice");
    const [next, replay] = await Promise.all([
      invoiceSubmissionKey(kind, "invoice", true, submitted),
      invoiceSubmissionKey(kind, "invoice", true, submitted),
    ]);
    expect(next).not.toBe(submitted);
    expect(replay).toBe(next);
    expect(await invoiceSubmissionKey(kind, "invoice")).toBe(next);
  });
});
