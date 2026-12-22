import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // The dev server and Playwright use 127.0.0.1; allow its dev resources (HMR).
  allowedDevOrigins: ["127.0.0.1"],
  partialPrefetching: true,
  // The agent reads its prompts from docs/agent/system-prompt.md at runtime.
  outputFileTracingIncludes: { "/chat": ["./docs/agent/system-prompt.md"] },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
