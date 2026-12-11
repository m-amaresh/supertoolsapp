import { defineConfig } from "vitest/config";

const isCi = process.env.CI === "true";

/**
 * Browser tests need a production build and Chromium. Each file starts its own
 * `next start` on a free port and its own browser, so files run in parallel.
 * Tests inside a file share one page and stay sequential. Two workers leave
 * headroom on a 4-core runner for the timing-sensitive files (swipes, reduced
 * motion); raise with care.
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/e2e/**/*.test.ts"],
    globals: true,
    fileParallelism: true,
    maxWorkers: 2,
    testTimeout: 30_000,
    hookTimeout: 120_000,
    reporters: isCi
      ? [
          "github-actions",
          ["junit", { outputFile: "./test-results/vitest-e2e.xml" }],
        ]
      : ["default"],
  },
});
