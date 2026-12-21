import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Database tests run against the local Supabase stack (`npm run db:start`)
// using the keys `npm run db:env` writes to .env.local.
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: { "server-only": fileURLToPath(new URL("./tests/unit/server-only-stub.ts", import.meta.url)) },
  },
  test: {
    include: ["tests/db/**/*.test.ts"],
    setupFiles: ["tests/db/setup-env.ts"],
    environment: "node",
    testTimeout: 20_000,
    hookTimeout: 30_000,
    fileParallelism: false,
  },
});
