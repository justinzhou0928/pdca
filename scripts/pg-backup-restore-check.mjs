import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

/**
 * PostgreSQL dump/restore roundtrip check.
 *
 * Required: PDCA_TEST_DATABASE_URL pointing at the disposable CI/test database.
 * Optional: PDCA_PG_CONTAINER runs pg_dump/pg_restore inside that container (used in CI so
 * the client version always matches the postgres:17 service). Without it, the commands
 * are taken from PATH or PDCA_PG_BIN (used for local verification).
 *
 * The script creates a uniquely named marker table, dumps the database, restores into a
 * temporary database, compares the marker and app table counts, then removes everything.
 */
const sourceUrl = process.env.PDCA_TEST_DATABASE_URL?.trim();
if (!sourceUrl) {
  console.error("[pg-backup-restore] 需要设置 PDCA_TEST_DATABASE_URL");
  process.exit(1);
}
const container = process.env.PDCA_PG_CONTAINER?.trim() || "";
const pgBin = process.env.PDCA_PG_BIN?.trim() || "";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const binary = (name) =>
  pgBin ? join(pgBin, process.platform === "win32" ? `${name}.exe` : name) : name;
const suffix = randomBytes(6).toString("hex");
const marker = randomBytes(12).toString("hex");
const probeTable = `pdca_restore_probe_${suffix}`;
const targetDb = `pdca_restore_${suffix}`;
const dumpName = `pdca_restore_${suffix}.dump`;
const localBase = join(root, ".tools");
if (!container) mkdirSync(localBase, { recursive: true });
const localDir = container ? null : mkdtempSync(join(localBase, "pg-backup-restore-"));
const dumpPath = container ? `/tmp/${dumpName}` : join(localDir, "database.dump");

function withDatabase(url, database) {
  const next = new URL(url);
  next.pathname = `/${database}`;
  return next.toString();
}

function runTool(tool, args) {
  if (container) {
    const password = decodeURIComponent(new URL(sourceUrl).password);
    const dockerArgs = ["exec", "-i"];
    if (password) dockerArgs.push("-e", `PGPASSWORD=${password}`);
    dockerArgs.push(container, tool, ...args);
    execFileSync("docker", dockerArgs, { stdio: "inherit" });
    return;
  }
  execFileSync(binary(tool), args, { stdio: "inherit" });
}

const parsed = new URL(sourceUrl);
const user = decodeURIComponent(parsed.username);
const sourceDb = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
const source = new pg.Client({ connectionString: sourceUrl });
const admin = new pg.Client({ connectionString: withDatabase(sourceUrl, "postgres") });
let target;
let failed = false;

try {
  await source.connect();
  await admin.connect();

  await source.query(`drop table if exists public.${probeTable}`);
  await source.query(
    `create table public.${probeTable} (id integer primary key, marker text not null)`,
  );
  await source.query(`insert into public.${probeTable} values (1, $1)`, [marker]);
  const sourceCounts = (
    await source.query(
      `select (select count(*)::int from app.projects) as projects,
              (select count(*)::int from app.schema_migrations) as migrations`,
    )
  ).rows[0];

  await admin.query(`create database "${targetDb}"`);
  const targetUrl = withDatabase(sourceUrl, targetDb);

  if (container) {
    runTool("pg_dump", [
      "-U",
      user,
      "-d",
      sourceDb,
      "--format=custom",
      "--no-owner",
      "--no-privileges",
      "--file",
      dumpPath,
    ]);
    runTool("pg_restore", ["-U", user, "-d", targetDb, "--no-owner", "--no-privileges", dumpPath]);
  } else {
    runTool("pg_dump", [
      "--format=custom",
      "--no-owner",
      "--no-privileges",
      "--file",
      dumpPath,
      sourceUrl,
    ]);
    runTool("pg_restore", ["--no-owner", "--no-privileges", "--dbname", targetUrl, dumpPath]);
  }

  target = new pg.Client({ connectionString: targetUrl });
  await target.connect();
  const restoredMarker = (
    await target.query(`select marker from public.${probeTable} where id = 1`)
  ).rows[0]?.marker;
  if (restoredMarker !== marker) throw new Error("恢复后的标记数据不一致");
  const targetCounts = (
    await target.query(
      `select (select count(*)::int from app.projects) as projects,
              (select count(*)::int from app.schema_migrations) as migrations`,
    )
  ).rows[0];
  if (
    targetCounts.projects !== sourceCounts.projects ||
    targetCounts.migrations !== sourceCounts.migrations
  ) {
    throw new Error(
      `恢复后的计数不一致：源 ${JSON.stringify(sourceCounts)}，目标 ${JSON.stringify(targetCounts)}`,
    );
  }
  console.log(
    `[pg-backup-restore] 通过：projects=${targetCounts.projects}, migrations=${targetCounts.migrations}`,
  );
} catch (error) {
  failed = true;
  console.error(`[pg-backup-restore] 失败：${error.message}`);
} finally {
  await target?.end().catch(() => {});
  await source.query(`drop table if exists public.${probeTable}`).catch(() => {});
  await admin.query(`drop database if exists "${targetDb}" with (force)`).catch(() => {});
  await source.end().catch(() => {});
  await admin.end().catch(() => {});
  if (container) {
    try {
      execFileSync("docker", ["exec", container, "rm", "-f", dumpPath], { stdio: "ignore" });
    } catch {
      // Best-effort cleanup; the CI service container disappears with the job.
    }
  } else if (localDir) {
    rmSync(localDir, { recursive: true, force: true });
  }
}
process.exit(failed ? 1 : 0);
