import { serve } from "@hono/node-server";
import type { Hono } from "hono";
import type { PgPool } from "./infra/db.js";
import type { AppEnv } from "./infra/http.js";
import type { DatabaseResolution } from "./infra/database-config.js";
import { loadLocalEnv } from "./infra/env.js";

// Load TZ before importing modules that compute business days.
loadLocalEnv();
process.env.TZ = process.env.TZ ?? "Asia/Shanghai";

const { closePool, dataDirectory, getPool } = await import("./infra/db.js");
const { runMigrations } = await import("./db/pg/migrate.js");
const { applyDatabaseSelection, databaseConfigPath, resolveDatabase, writeDatabaseSelection } = await import(
  "./infra/database-config.js"
);
const { resolveWebDir } = await import("./infra/web-static.js");

const port = Number(process.env.PORT ?? 3000);
const hostname = process.env.HOST?.trim() || "127.0.0.1";
const webDir = resolveWebDir();

if (process.env.NODE_ENV === "production" && !process.env.BETTER_AUTH_SECRET?.trim()) {
  console.error("[pdca] 生产环境必须设置 BETTER_AUTH_SECRET（至少 32 字节随机串），可参考 .env.example。");
  process.exit(1);
}

type FetchHandler = (request: Request) => Response | Promise<Response>;
type ConfiguredResolution = Extract<DatabaseResolution, { kind: "configured" }>;

// PGlite has a single connection, so transaction boundaries must not interleave across requests.
function buildFetchHandler(app: Hono<AppEnv>, pool: PgPool): FetchHandler {
  if (!pool.embedded) return (request) => app.fetch(request);
  let requestChain = Promise.resolve();
  return (request) => {
    const run = requestChain.then(() => app.fetch(request));
    requestChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
}

function logDatabase(resolution: ConfiguredResolution): void {
  if (resolution.engine === "pglite") {
    const suffix = resolution.source === "config" ? "（配置文件）" : "";
    console.log(`[pdca] 使用内置数据库（PGlite）${suffix}：${dataDirectory()}`);
  } else {
    console.log(`[pdca] 使用外部 PostgreSQL（${resolution.source === "env" ? "DATABASE_URL" : "配置文件"}）`);
  }
}

let handler: FetchHandler = () => new Response("Service is starting", { status: 503 });
let setupRequired = false;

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
    await runMigrations(pool);
    const { createApp } = await import("./app.js");
    handler = buildFetchHandler(createApp({ pool, webDir }), pool);
    logDatabase(resolution);
    if (webDir) {
      console.log(`[pdca] Web 静态文件：${webDir}`);
    } else {
      console.log("[pdca] 未找到构建后的 Web 静态文件，仅提供 API；可运行 npm run build 生成。");
    }
  } catch (error) {
    console.error(`[pdca] 启动失败：${(error as Error).message}`);
    await closePool();
    process.exit(1);
  }
} else {
  setupRequired = true;
  const { createSetupApp } = await import("./infra/setup-app.js");
  const setupApp = createSetupApp({
    webDir,
    onComplete: async (selection) => {
      const previousUrl = process.env.DATABASE_URL;
      applyDatabaseSelection(selection);
      try {
        const pool = getPool();
        await runMigrations(pool);
        writeDatabaseSelection(selection);
        const { createApp } = await import("./app.js");
        handler = buildFetchHandler(createApp({ pool, webDir }), pool);
        setupRequired = false;
        console.log(`[pdca] 数据库配置已保存：${databaseConfigPath()}`);
        if (selection.type === "pglite") {
          console.log(`[pdca] 使用内置数据库（PGlite）：${dataDirectory()}`);
        } else {
          console.log("[pdca] 使用外部 PostgreSQL（安装向导）");
        }
        console.log("[pdca] 初始化完成，请刷新页面并创建第一个账号（首位用户自动成为平台管理员）。");
      } catch (error) {
        await closePool().catch(() => undefined);
        if (previousUrl === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = previousUrl;
        throw error;
      }
    },
  });
  handler = (request) => setupApp.fetch(request);
}

const server = serve({ fetch: (request) => handler(request), hostname, port }, (info) => {
  console.log(`[pdca] 服务已启动：http://${hostname}:${info.port}/api/health`);
  if (setupRequired) {
    const displayHost = hostname === "0.0.0.0" || hostname === "::" ? "服务器地址" : hostname;
    console.log(`[pdca] 首次运行安装向导已启用：请在浏览器打开 http://${displayHost}:${info.port}/`);
    console.log(`[pdca] 数据库配置将保存到：${databaseConfigPath()}`);
  } else {
    console.log(`[pdca] 登录方式：邮箱密码${process.env.GITHUB_CLIENT_ID ? " + GitHub OAuth" : ""}`);
  }
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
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
if (process.env.PDCA_DESKTOP === "1") {
  process.stdin.resume();
  const stopOnStdinClose = () => void shutdown("desktop-stdin");
  process.stdin.once("end", stopOnStdinClose);
  process.stdin.once("close", stopOnStdinClose);
}

server.on("error", (error: Error) => {
  const code = (error as NodeJS.ErrnoException).code;
  if (code === "EADDRINUSE") {
    console.error(`[pdca] 端口 ${port} 已被占用，服务没有启动。`);
  } else {
    console.error(`[pdca] 服务启动失败：${error.message}`);
  }
  process.exit(1);
});
