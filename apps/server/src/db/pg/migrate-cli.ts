import { loadLocalEnv } from "../../infra/env.js";

loadLocalEnv();

const { closePool, dataDirectory, getPool, isEmbeddedDatabase } = await import("../../infra/db.js");
const { runMigrations } = await import("./migrate.js");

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
