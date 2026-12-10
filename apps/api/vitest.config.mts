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
  },
});
