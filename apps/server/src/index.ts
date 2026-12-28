import { serve } from "@hono/node-server";
import { loadLocalEnv } from "./infra/env.js";

// Load TZ before importing modules that compute business days.
loadLocalEnv();
process.env.TZ = process.env.TZ ?? "Asia/Shanghai";

const { closePool, dataDirectory, getPool, isEmbeddedDatabase } = await import("./infra/db.js");
const { runMigrations } = await import("./db/pg/migrate.js");

const port = Number(process.env.PORT ?? 3000);
const hostname = process.env.HOST?.trim() || "127.0.0.1";
const pool = getPool();

try {
  await runMigrations(pool);
  console.log(
    isEmbeddedDatabase()
      ? `[pdca] 使用内置数据库（PGlite）：${dataDirectory()}`
      : "[pdca] 使用外部 PostgreSQL（DATABASE_URL）",
  );
} catch (error) {
  console.error(`[pdca] 数据库初始化失败：${(error as Error).message}`);
  await closePool();
  process.exit(1);
}

const { createApp } = await import("./app.js");
const { resolveWebDir } = await import("./infra/web-static.js");
const webDir = resolveWebDir();
if (webDir) {
  console.log(`[pdca] Web 静态文件：${webDir}`);
} else {
  console.log("[pdca] 未找到构建后的 Web 静态文件，仅提供 API；可运行 npm run build 生成。");
}
const app = createApp({ pool, webDir });

// PGlite has a single connection, so transaction boundaries must not interleave across requests.
let requestChain = Promise.resolve();
const fetchHandler = pool.embedded
  ? (request: Request) => {
      const run = requestChain.then(() => app.fetch(request));
      requestChain = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    }
  : app.fetch;

const server = serve({ fetch: fetchHandler, hostname, port }, (info) => {
  console.log(`[pdca] 服务已启动：http://${hostname}:${info.port}/api/health`);
  console.log(
    `[pdca] 登录方式：邮箱密码${process.env.GITHUB_CLIENT_ID ? " + GitHub OAuth" : ""}`,
  );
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
if (process.env.PDCA_DESKTOP === "1" && typeof process.send === "function") {
  process.on("message", (message: unknown) => {
    if (message && typeof message === "object" && (message as { type?: string }).type === "shutdown") {
      void shutdown("desktop");
    }
  });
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
