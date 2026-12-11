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
    // The same goes for the hooks: booting the API and creating an Airport takes long
    // enough to pass Vitest's 10 second default when the suites run in parallel.
    hookTimeout: 30000,
  },
});
