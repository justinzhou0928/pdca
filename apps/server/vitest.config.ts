import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    env: {
      PDCA_INSECURE_DEV: "1",
      PDCA_TIMEZONE: "Asia/Shanghai",
    },
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["**/*.test.ts", "src/test/**", "src/index.ts", "src/db/pg/migrate-cli.ts"],
      reporter: ["text", "text-summary"],
      thresholds: {
        lines: 80,
        statements: 75,
        functions: 70,
        branches: 60,
      },
    },
  },
});
