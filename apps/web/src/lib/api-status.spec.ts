import { describe, expect, it } from "vitest";
import { apiUrl, statusAfterCheck } from "./api-status";

describe("statusAfterCheck", () => {
  it("is up when the health check answers OK", () => {
    expect(statusAfterCheck({ ok: true })).toBe("up");
  });

  it("is waking when the API answers with an error status", () => {
    expect(statusAfterCheck({ ok: false })).toBe("waking");
  });

  it("is waking when the request fails outright (API asleep)", () => {
    expect(statusAfterCheck(new TypeError("fetch failed"))).toBe("waking");
  });
});

describe("apiUrl", () => {
  it("joins the path onto the API base URL", () => {
    expect(apiUrl("/health", "https://api.example.com")).toBe("https://api.example.com/health");
  });
});
