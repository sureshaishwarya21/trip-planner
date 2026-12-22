import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The eval set (evals/), run with `npm run eval`. Calls the real Anthropic API,
// so it runs only when started by hand or, from Feb 1, by CI (.github/workflows/evals.yml).
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: { "server-only": fileURLToPath(new URL("./tests/unit/server-only-stub.ts", import.meta.url)) },
  },
  test: {
    include: ["evals/**/*.eval.ts"],
    setupFiles: ["tests/db/setup-env.ts"],
    environment: "node",
    testTimeout: 20 * 60_000,
    fileParallelism: false,
  },
});
