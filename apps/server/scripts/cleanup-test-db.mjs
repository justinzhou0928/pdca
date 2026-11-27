import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..", "..", "..");
const envFile = path.join(repoRoot, ".env.local");
const env = {};
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (match) env[match[1]] = match[2].trim();
  }
}

const url = env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST missing");
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const db = await client.query("select current_database() as db");
  const name = db.rows[0].db;
  if (name !== "pdca_test") {
    throw new Error(`refusing to clean non-test database: ${name}`);
  }

  // tenancy.invitation 已在 0010 迁移删除，不能再列在 truncate 清单里
  await client.query(`
    truncate table
      app.actions, app.logs, app.reviews, app.items, app.admin_audit_events,
      tenancy.member, tenancy.organization,
      auth.session, auth.account, auth.verification, auth.user
    restart identity cascade
  `);
  console.log(`[cleanup] ${name}: test data truncated`);
} finally {
  await client.end();
}
