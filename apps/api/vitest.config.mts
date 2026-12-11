import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

// SWC instead of esbuild so NestJS decorator metadata (emitDecoratorMetadata) survives in tests.
export default defineConfig({
  plugins: [swc.vite({ module: { type: "es6" } })],
  test: {
    include: ["src/**/*.spec.ts"],
    setupFiles: ["src/test-setup.ts"],
    globalSetup: ["src/test/global-setup.ts"],
    environment: "node",
    // The HTTP suites boot the real API and talk to Postgres. A case that signs in
    // several Airport roles and reads their audit logs makes dozens of round trips,
    // which does not fit in Vitest's 5 second default once the suites run in parallel.
    testTimeout: 30000,
    // The pricing worker reads a queue of its own. A dev server running against the
    // same database would otherwise take the test's jobs, settle them under its own
    // code, and leave the test unable to tell which worker priced an Invoice.
    env: { INVOICE_PRICING_QUEUE: "price-invoice-test" },
  },
});
