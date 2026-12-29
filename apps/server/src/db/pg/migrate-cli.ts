import { loadLocalEnv } from "../../infra/env.js";

loadLocalEnv();

const { applyDatabaseSelection, resolveDatabase } = await import("../../infra/database-config.js");
const { closePool, dataDirectory, getPool, isEmbeddedDatabase } = await import("../../infra/db.js");
const { runMigrations } = await import("./migrate.js");

const resolution = resolveDatabase();
if (resolution.kind === "error") {
  console.error(`[db] ${resolution.message}`);
  process.exit(1);
}
if (resolution.kind === "setup-required") {
  console.error(
    "[db] 尚未配置数据库：请设置 DATABASE_URL、PDCA_SETUP=off 或通过安装向导生成 pdca.config.json 后重试",
  );
  process.exit(1);
}
// Match the server: DATABASE_URL wins, then the installer's pdca.config.json, then PGlite.
applyDatabaseSelection(
  resolution.engine === "postgresql"
    ? { type: "postgresql", url: resolution.url }
    : { type: "pglite" },
);

const pool = getPool();
try {
  await pool.exclusive(() => runMigrations(pool));
  const target = isEmbeddedDatabase() ? `内置 PGlite（${dataDirectory()}）` : "外部 PostgreSQL";
  console.log(`[db] ${target} 迁移完成`);
} catch (error) {
  console.error(`[db] 迁移失败：${(error as Error).message}`);
  process.exitCode = 1;
} finally {
  await closePool();
}
