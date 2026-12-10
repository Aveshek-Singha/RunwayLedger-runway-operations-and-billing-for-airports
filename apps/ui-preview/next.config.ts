import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // @runwayledger/ui ships TypeScript and CSS modules from source; Next compiles them with the app.
  transpilePackages: ["@runwayledger/ui"],
  // The repo keeps its own agent instructions; do not generate an AGENTS.md here.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
