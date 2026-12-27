import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PgPool } from "../../infra/db.js";

const MIGRATION_LOCK = 73_821_120;
const MIGRATIONS_DIR = fileURLToPath(new URL("./migrations", import.meta.url));
const MIGRATION_FILE = /^\d{4}_.+\.sql$/;

interface ExistingObjects {
  legacy: string | null;
  objectives: string | null;
  migrations: string | null;
}

/**
 * Apply numbered SQL migrations in order, each in its own transaction, and record the applied
 * file name in app.schema_migrations. Works for both PGlite and external PostgreSQL.
 * This project has no compatibility layer: v1 tables and an unjournaled old local demo database
 * are rejected with a clear message.
 */
export async function runMigrations(pool: PgPool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("select pg_advisory_lock($1)", [MIGRATION_LOCK]);

    const existing = await client.query<ExistingObjects>(
      `select to_regclass('app.items')::text as legacy,
              to_regclass('app.objectives')::text as objectives,
              to_regclass('app.schema_migrations')::text as migrations`,
    );
    const row = existing.rows[0];
    if (row?.legacy) {
      throw new Error("检测到旧版 v1 数据表（app.items）。本版本没有兼容层，请使用全新的数据库。");
    }
    if (row?.objectives && !row.migrations) {
      throw new Error(
        "检测到旧版本地演示数据库（没有迁移记录）。请删除本地数据目录（默认 data/pglite）后重启；外部数据库请使用空库。",
      );
    }

    await client.query("create schema if not exists app");
    await client.query(
      `create table if not exists app.schema_migrations (
         name text primary key,
         applied_at timestamptz not null default now()
       )`,
    );
    const appliedRows = await client.query<{ name: string }>(
      "select name from app.schema_migrations order by name",
    );
    const applied = new Set(appliedRows.rows.map((item) => item.name));

    const files = readdirSync(MIGRATIONS_DIR)
      .filter((name) => MIGRATION_FILE.test(name))
      .sort();

    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = readFileSync(path.join(MIGRATIONS_DIR, file), "utf8").replaceAll(
        "--> statement-breakpoint",
        "",
      );
      await client.query("begin");
      try {
        await client.query(sql);
        await client.query("insert into app.schema_migrations (name) values ($1)", [file]);
        await client.query("commit");
      } catch (error) {
        try {
          await client.query("rollback");
        } catch {
          // Keep the original migration error.
        }
        throw new Error(`迁移 ${file} 失败：${(error as Error).message}`, { cause: error });
      }
    }
  } finally {
    try {
      await client.query("select pg_advisory_unlock($1)", [MIGRATION_LOCK]);
    } catch {
      // The lock is also released when the connection closes.
    }
    client.release();
  }
}
