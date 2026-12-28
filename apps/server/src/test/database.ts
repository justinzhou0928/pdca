import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Integration-test database facade. Uses an isolated PGlite directory by default; set
 * PDCA_TEST_DATABASE_URL to run the same suite against a real PostgreSQL service in CI.
 */
export async function createTestDatabase() {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), "pdca-integration-"));
  const externalUrl = process.env.PDCA_TEST_DATABASE_URL?.trim();
  process.env.PDCA_INSECURE_DEV = "1";
  process.env.PDCA_TIMEZONE = "Asia/Shanghai";
  process.env.BETTER_AUTH_URL = "http://127.0.0.1:3000";
  process.env.PDCA_DATA_DIR = path.join(tempDir, "pglite");
  if (externalUrl) process.env.DATABASE_URL = externalUrl;
  else delete process.env.DATABASE_URL;

  const { closePool, getPool } = await import("../infra/db.js");
  const { runMigrations } = await import("../db/pg/migrate.js");
  const pool = getPool();
  await pool.exclusive(() => runMigrations(pool));

  return {
    pool,
    external: Boolean(externalUrl),
    async reset(): Promise<void> {
      await pool.exclusive(() => pool.query('truncate table auth."user" cascade'));
    },
    async cleanup(): Promise<void> {
      await closePool();
      rmSync(tempDir, { recursive: true, force: true });
    },
  };
}
