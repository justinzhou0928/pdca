import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      // Pure domain helpers are verified without a database. DB-bound services are exercised
      // by the opt-in integration suite when a PostgreSQL test database is configured.
      include: ["src/modules/work/dto.ts", "src/modules/timeline/activity.ts"],
      exclude: ["**/*.test.ts"],
      reporter: ["text-summary"],
      thresholds: {
        lines: 85,
        statements: 85,
        functions: 90,
        branches: 50,
      },
    },
  },
});
