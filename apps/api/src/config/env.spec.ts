import { describe, expect, it } from "vitest";
import { loadEnv } from "./env";

const valid = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  DIRECT_DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  WEB_ORIGIN: "http://localhost:3000",
  BETTER_AUTH_SECRET: "a-test-secret-that-is-at-least-32-characters",
};

describe("loadEnv", () => {
  it("applies defaults for optional variables", () => {
    const env = loadEnv(valid);
    expect(env.NODE_ENV).toBe("development");
    expect(env.PORT).toBe(4000);
  });

  it("coerces PORT from a string", () => {
    expect(loadEnv({ ...valid, PORT: "8080" }).PORT).toBe(8080);
  });

  it("rejects a Better Auth secret shorter than 32 characters", () => {
    expect(() => loadEnv({ ...valid, BETTER_AUTH_SECRET: "short" })).toThrow(/BETTER_AUTH_SECRET/);
  });

  it("names every missing variable in one error", () => {
    expect(() => loadEnv({ WEB_ORIGIN: "http://localhost:3000" })).toThrow(
      /DATABASE_URL[\s\S]*DIRECT_DATABASE_URL/,
    );
  });
});
