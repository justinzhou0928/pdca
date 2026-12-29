import { serve } from "@hono/node-server";
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Hono } from "hono";
import type { PgPool } from "./infra/db.js";
import type { AppEnv } from "./infra/http.js";
import type { DatabaseResolution } from "./infra/database-config.js";
import { loadLocalEnv } from "./infra/env.js";
import { readServerConfig, resolveSetupToken, type ServerConfig } from "./infra/config.js";
import type { SetupCompletion, SetupStage } from "./infra/setup-app.js";

// Load local env and the validated business timezone before modules that compute business days.
loadLocalEnv();
let config: ServerConfig;
try {
  config = readServerConfig();
} catch (error) {
  console.error(`[pdca] ${(error as Error).message}`);
  process.exit(1);
}
process.env.TZ = config.timezone;

const { closePool, dataDirectory, getPool } = await import("./infra/db.js");
const { runMigrations } = await import("./db/pg/migrate.js");
const { applyDatabaseSelection, databaseConfigPath, resolveDatabase, writeDatabaseSelection } =
  await import("./infra/database-config.js");
const { resolveWebDir } = await import("./infra/web-static.js");

const webDir = resolveWebDir();
const desktopRuntime = process.env.PDCA_DESKTOP === "1";

type FetchHandler = (request: Request, env?: unknown) => Response | Promise<Response>;
type ConfiguredResolution = Extract<DatabaseResolution, { kind: "configured" }>;

// PGlite has a single connection, so every request runs under the pool's exclusive lease.
// Background jobs and migrations acquire the same lease instead of relying on HTTP ordering.
function buildFetchHandler(app: Hono<AppEnv>, pool: PgPool): FetchHandler {
  return (request, env) =>
    pool.exclusive(async () => await app.fetch(request, env as Record<string, unknown>));
}

function logDatabase(resolution: ConfiguredResolution): void {
  if (resolution.engine === "pglite") {
    const suffix = resolution.source === "config" ? "（配置文件）" : "";
    console.log(`[pdca] 使用内置数据库（PGlite）${suffix}：${dataDirectory()}`);
  } else {
    console.log(
      `[pdca] 使用外部 PostgreSQL（${resolution.source === "env" ? "DATABASE_URL" : "配置文件"}）`,
    );
  }
}

function writeDesktopHandshake(port: number): void {
  if (!desktopRuntime) return;
  const file = process.env.PDCA_DESKTOP_HANDSHAKE_FILE?.trim();
  if (!file) return;
  const challenge = process.env.PDCA_DESKTOP_HEALTH_CHALLENGE?.trim();
  if (!challenge) return;
  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify({ port, pid: process.pid, challenge })}\n`, {
    encoding: "utf8",
    mode: 0o600,
  });
  renameSync(temporary, file);
}

function removeDesktopHandshake(): void {
  const file = process.env.PDCA_DESKTOP_HANDSHAKE_FILE?.trim();
  if (!file) return;
  try {
    rmSync(file, { force: true });
  } catch {
    // Best-effort cleanup; the next launch replaces the file before waiting for readiness.
  }
}

let handler: FetchHandler = () => new Response("Service is starting", { status: 503 });
let setupStage: SetupStage | null = null;
let setupToken = "";
let setupTokenGenerated = false;
let stopRecurrenceScheduler: (() => void) | null = null;

async function mountMainApp(pool: PgPool): Promise<void> {
  const { createApp } = await import("./app.js");
  handler = buildFetchHandler(createApp({ pool, webDir }), pool);
  setupStage = null;
  stopRecurrenceScheduler?.();
  const { startRecurringScheduler } = await import("./modules/calendar/recurrence-scheduler.js");
  stopRecurrenceScheduler = startRecurringScheduler(pool);
  if (webDir) {
    console.log(`[pdca] Web 静态文件：${webDir}`);
  } else {
    console.log("[pdca] 未找到构建后的 Web 静态文件，仅提供 API；可运行 npm run build 生成。");
  }
}

async function hasPlatformAdmin(pool: PgPool): Promise<boolean> {
  const result = await pool.exclusive(() =>
    pool.query<{ one: number }>('select 1 as one from auth."user" where role = $1 limit 1', [
      "admin",
    ]),
  );
  return Boolean(result.rows[0]);
}

function mountSetupApp(
  stage: SetupStage,
  onComplete: (completion: SetupCompletion) => Promise<void>,
): Promise<void> {
  return import("./infra/setup-app.js").then(({ createSetupApp }) => {
    const token = resolveSetupToken();
    setupToken = token.token;
    setupTokenGenerated = token.generated;
    setupStage = stage;
    const setupApp = createSetupApp({
      webDir,
      stage,
      setupToken: setupToken,
      onComplete,
    });
    handler = (request, env) => setupApp.fetch(request, env as Record<string, unknown>);
  });
}

async function completeFirstStage(completion: SetupCompletion): Promise<void> {
  const selection = completion.database;
  if (!selection) throw new Error("缺少数据库设置");
  const previousUrl = process.env.DATABASE_URL;
  applyDatabaseSelection(selection);
  let configurationSaved = false;
  try {
    const pool = getPool();
    await pool.exclusive(async () => {
      await runMigrations(pool);
      writeDatabaseSelection(selection);
      configurationSaved = true;
      const { createInitialAdmin } = await import("./modules/identity/auth.js");
      await createInitialAdmin(completion.admin, pool);
    });
    console.log(`[pdca] 数据库配置已保存：${databaseConfigPath()}`);
    if (selection.type === "pglite") {
      console.log(`[pdca] 使用内置数据库（PGlite）：${dataDirectory()}`);
    } else {
      console.log("[pdca] 使用外部 PostgreSQL（安装向导）");
    }
    console.log("[pdca] 初始化完成，平台管理员已创建。");
    await mountMainApp(getPool());
  } catch (error) {
    await closePool().catch(() => undefined);
    if (!configurationSaved) {
      if (previousUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousUrl;
    }
    throw error;
  }
}

async function completeAdminStage(completion: SetupCompletion): Promise<void> {
  const pool = getPool();
  await pool.exclusive(async () => {
    const { createInitialAdmin } = await import("./modules/identity/auth.js");
    await createInitialAdmin(completion.admin, pool);
  });
  console.log("[pdca] 平台管理员已创建。");
  await mountMainApp(pool);
}

const resolution = resolveDatabase();
if (resolution.kind === "error") {
  console.error(`[pdca] ${resolution.message}`);
  process.exit(1);
}

if (resolution.kind === "configured") {
  applyDatabaseSelection(
    resolution.engine === "postgresql"
      ? { type: "postgresql", url: resolution.url }
      : { type: "pglite" },
  );
  try {
    const pool = getPool();
    await pool.exclusive(() => runMigrations(pool));
    logDatabase(resolution);
    const adminExists = await hasPlatformAdmin(pool);
    if (!adminExists && !desktopRuntime) {
      await mountSetupApp("admin", completeAdminStage);
    } else {
      await mountMainApp(pool);
    }
  } catch (error) {
    console.error(`[pdca] 启动失败：${(error as Error).message}`);
    await closePool();
    process.exit(1);
  }
} else {
  await mountSetupApp("database", completeFirstStage);
}

const server = serve(
  { fetch: (request, env) => handler(request, env), hostname: config.host, port: config.port },
  (info) => {
    writeDesktopHandshake(info.port);
    console.log(`[pdca] 服务已启动：http://${config.host}:${info.port}/api/health`);
    if (setupStage) {
      const displayHost =
        config.host === "0.0.0.0" || config.host === "::" ? "服务器地址" : config.host;
      console.log(
        `[pdca] 首次运行安装向导已启用（${setupStage === "database" ? "数据库与管理员" : "管理员"}阶段）：`,
      );
      console.log(`[pdca] 请在浏览器打开 http://${displayHost}:${info.port}/`);
      if (setupTokenGenerated) {
        console.log(`[pdca] 本次安装令牌：${setupToken}`);
      } else {
        console.log("[pdca] 安装令牌来自 PDCA_SETUP_TOKEN。");
      }
      console.log(`[pdca] 数据库配置将保存到：${databaseConfigPath()}`);
    } else {
      console.log(`[pdca] 登录方式：邮箱密码${config.github ? " + GitHub OAuth" : ""}`);
    }
  },
);

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  removeDesktopHandshake();
  stopRecurrenceScheduler?.();
  stopRecurrenceScheduler = null;
  console.log(`[pdca] 收到 ${signal}，停止接收新请求`);
  server.close(async (error) => {
    if (error) console.error(`[pdca] 关闭 HTTP 服务失败：${error.message}`);
    await closePool().catch((cause) => console.error("[pdca] 关闭数据库失败", cause));
    process.exit(error ? 1 : 0);
  });
  setTimeout(() => {
    console.error("[pdca] 优雅停机超时，强制退出");
    process.exit(1);
  }, 10_000).unref();
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
// Tauri desktop shells keep the Node child's stdin open and close it on exit. EOF is the
// graceful shutdown signal, including when the shell exits unexpectedly.
if (desktopRuntime) {
  process.stdin.resume();
  const stopOnStdinClose = () => void shutdown("desktop-stdin");
  process.stdin.once("end", stopOnStdinClose);
  process.stdin.once("close", stopOnStdinClose);
}

server.on("error", (error: Error) => {
  const code = (error as NodeJS.ErrnoException).code;
  if (code === "EADDRINUSE") {
    console.error(`[pdca] 端口 ${config.port} 已被占用，服务没有启动。`);
  } else {
    console.error(`[pdca] 服务启动失败：${error.message}`);
  }
  process.exit(1);
});
