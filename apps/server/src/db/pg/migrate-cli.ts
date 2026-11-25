import { fileURLToPath } from "node:url";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { loadLocalEnv } from "../../lib/env.js";

loadLocalEnv();

/**
 * PG 迁移（必须用 owner 连接串 DATABASE_URL / DATABASE_URL_TEST）。
 * 用法：
 *   npx tsx src/db/pg/migrate-cli.ts          # 迁移生产库 pdca
 *   npx tsx src/db/pg/migrate-cli.ts --test   # 迁移测试库 pdca_test
 * 迁移后自动给应用角色 pdca_app 授予表/序列权限。
 */

const useTest = process.argv.includes("--test");
const url = useTest ? process.env.DATABASE_URL_TEST : process.env.DATABASE_URL;
if (!url) {
  console.error(`[db] 缺少 ${useTest ? "DATABASE_URL_TEST" : "DATABASE_URL"}（owner 连接串）`);
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: url, max: 2 });

/** 把 drizzle 默认账本一次性搬到 app，避免正式库保留 vendor schema。 */
async function moveLegacyMigrationLedger(): Promise<void> {
  const res = await pool.query(`
    select to_regclass('app._migrations') as next,
           to_regclass('drizzle.__drizzle_migrations') as legacy
  `);
  const { next, legacy } = res.rows[0] as { next: string | null; legacy: string | null };

  if (next && legacy) {
    throw new Error("迁移账本同时存在于 app._migrations 和 drizzle.__drizzle_migrations，拒绝自动处理");
  }
  if (!legacy) return;

  await pool.query('alter table drizzle."__drizzle_migrations" set schema app');
  await pool.query('alter table app."__drizzle_migrations" rename to "_migrations"');
  await pool.query("drop schema if exists drizzle");
  console.log("[db] 迁移账本已迁移到 app._migrations");
}

try {
  const dbRow = await pool.query("select current_database() as db, (select rolsuper from pg_roles where rolname = current_user) as super");
  const dbName = dbRow.rows[0].db as string;
  console.log(`[db] 目标库：${dbName}`);

  const appRole = await pool.query(
    "select rolname, rolsuper, rolbypassrls from pg_roles where rolname = 'pdca_app'",
  );
  const role = appRole.rows[0];
  if (!role) {
    console.error("[db] 角色 pdca_app 不存在，请先在实例上创建（NON-SUPERUSER）。");
    process.exit(1);
  }
  if (role.rolsuper || role.rolbypassrls) {
    console.error("[db] 拒绝继续：pdca_app 是超级用户或带 BYPASSRLS，会绕过 RLS。");
    process.exit(1);
  }

  const authRole = await pool.query(
    "select rolname, rolsuper, rolbypassrls from pg_roles where rolname = 'pdca_auth'",
  );
  const authRoleRow = authRole.rows[0];
  if (!authRoleRow) {
    console.error(
      "[db] 角色 pdca_auth 不存在。请先创建：CREATE ROLE pdca_auth LOGIN BYPASSRLS（密码自定）。",
    );
    process.exit(1);
  }
  if (authRoleRow.rolsuper) {
    console.error("[db] 拒绝继续：pdca_auth 不应是超级用户，只需要 BYPASSRLS。");
    process.exit(1);
  }
  if (!authRoleRow.rolbypassrls) {
    console.error("[db] 拒绝继续：pdca_auth 必须带 BYPASSRLS，否则 Better Auth 无法读取租户表。");
    process.exit(1);
  }

  await moveLegacyMigrationLedger();
  await migrate(drizzle(pool), {
    migrationsFolder: fileURLToPath(new URL("./migrations", import.meta.url)),
    migrationsSchema: "app",
    migrationsTable: "_migrations",
  });
  console.log("[db] schema 迁移完成");

  await pool.query(`
    create schema if not exists app;
    create schema if not exists tenancy;
    create schema if not exists auth;
    grant usage on schema public to pdca_app;
    grant select, insert, update, delete on all tables in schema public to pdca_app;
    grant usage, select, update on all sequences in schema public to pdca_app;
    alter default privileges in schema public grant select, insert, update, delete on tables to pdca_app;
    alter default privileges in schema public grant usage, select, update on sequences to pdca_app;
    grant usage on schema app to pdca_app;
    grant select, insert, update, delete on all tables in schema app to pdca_app;
    grant usage, select, update on all sequences in schema app to pdca_app;
    alter default privileges in schema app grant select, insert, update, delete on tables to pdca_app;
    alter default privileges in schema app grant usage, select, update on sequences to pdca_app;
    grant usage on schema tenancy to pdca_app;
    grant select, insert, update, delete on all tables in schema tenancy to pdca_app;
    grant usage, select, update on all sequences in schema tenancy to pdca_app;
    alter default privileges in schema tenancy grant select, insert, update, delete on tables to pdca_app;
    alter default privileges in schema tenancy grant usage, select, update on sequences to pdca_app;
    /* ---------- pdca_app：业务全量 + 身份最小面 ---------- */
    grant usage on schema auth to pdca_app;
    revoke all on all tables in schema auth from pdca_app;
    alter default privileges in schema auth revoke select, insert, update, delete on tables from pdca_app;
    alter default privileges in schema auth revoke usage, select, update on sequences from pdca_app;
    grant select, update, delete on auth."user" to pdca_app;

    /* ---------- pdca_auth：身份与租户边界专用，BYPASSRLS ---------- */
    grant usage on schema auth to pdca_auth;
    grant select, insert, update, delete on all tables in schema auth to pdca_auth;
    grant usage, select, update on all sequences in schema auth to pdca_auth;
    alter default privileges in schema auth grant select, insert, update, delete on tables to pdca_auth;
    alter default privileges in schema auth grant usage, select, update on sequences to pdca_auth;
    grant usage on schema tenancy to pdca_auth;
    grant select, insert, update, delete on all tables in schema tenancy to pdca_auth;
    grant usage, select, update on all sequences in schema tenancy to pdca_auth;
    alter default privileges in schema tenancy grant select, insert, update, delete on tables to pdca_auth;
    alter default privileges in schema tenancy grant usage, select, update on sequences to pdca_auth;
  `);
  console.log(`[db] pdca_app / pdca_auth 权限已授予（${dbName}）`);
} finally {
  await pool.end();
}
