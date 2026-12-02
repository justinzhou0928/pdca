import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { getAppPool, type PgPool } from "./db/pg/client.js";
import { loadLocalEnv } from "./lib/env.js";
import { startKumaHeartbeat } from "./lib/heartbeat.js";

// 业务日界线（今日/本周）按进程本地时区计算；默认锁定到业务时区，
// 避免部署机是 UTC 时“今天”整体偏 8 小时。
process.env.TZ = process.env.TZ ?? "Asia/Shanghai";

loadLocalEnv();

const port = Number(process.env.PORT ?? 3000);
const hostname = "127.0.0.1";

const appUrl = process.env.APP_DATABASE_URL;
if (!appUrl) {
  console.error("[pdca] 缺少 APP_DATABASE_URL（pdca_app 角色连接串，RLS 生效）。");
  console.error("[pdca] 请在仓库根目录 .env.local 配置，或运行迁移/导入时使用 owner 连接串。");
  process.exit(1);
}
if (!process.env.AUTH_DATABASE_URL) {
  console.error("[pdca] 缺少 AUTH_DATABASE_URL（pdca_auth 角色连接串，仅身份与租户表）。");
  process.exit(1);
}
if (/^(postgres|postgresql):\/\/[^@/]*super/i.test(appUrl)) {
  console.error("[pdca] APP_DATABASE_URL 看起来不是应用角色连接，拒绝以可能绕过 RLS 的方式启动。");
  process.exit(1);
}

const pool = getAppPool();

/**
 * 启动即验证运行角色。租户隔离依赖“应用角色不是超级用户、也没有 BYPASSRLS”，
 * 只靠连接串正则无法识别 owner 角色（部署手册里的 pdca 就是 superuser）。
 * 校验失败直接拒绝启动，避免 RLS 静默失效。
 */
async function assertAppRole(target: PgPool): Promise<void> {
  const result = await target.query<{
    current_user: string;
    rolsuper: boolean;
    rolbypassrls: boolean;
  }>("select current_user, rolsuper, rolbypassrls from pg_roles where rolname = current_user");
  const role = result.rows[0];
  if (!role) {
    throw new Error("无法读取当前数据库角色");
  }
  if (role.rolsuper || role.rolbypassrls) {
    console.error(
      `[pdca] 拒绝启动：运行角色 ${role.current_user} 具有 superuser/BYPASSRLS，RLS 会被绕过。`,
    );
    console.error("[pdca] 请把 APP_DATABASE_URL 换成 pdca_app（非超级用户、无 BYPASSRLS）。");
    process.exit(1);
  }
  console.log(`[pdca] 运行角色 ${role.current_user} 已确认受 RLS 约束`);
}

try {
  await assertAppRole(pool);
} catch (error) {
  console.error(`[pdca] 数据库连接或角色校验失败：${(error as Error).message}`);
  process.exit(1);
}

const app = createApp({ pool });

const server = serve({ fetch: app.fetch, hostname, port }, (info) => {
  console.log(`[pdca] 服务已启动：http://${hostname}:${info.port}/api/health`);
  const loginModes = [
    process.env.CASDOOR_URL ? "Casdoor" : "",
    process.env.AUTH_LOCAL_LOGIN !== "0" ? "本地应急" : "",
  ].filter(Boolean);
  console.log(`[pdca] 登录方式：${loginModes.join(" + ") || "未配置"}`);
});

// Uptime Kuma 推送心跳：仅在配置 KUMA_PUSH_URL 时启用；Kuma 能直连 /api/health 时不需要。
const kumaPushUrl = process.env.KUMA_PUSH_URL?.trim();
const stopHeartbeat = kumaPushUrl
  ? startKumaHeartbeat({
      url: kumaPushUrl,
      intervalMs: Number(process.env.KUMA_PUSH_INTERVAL_MS ?? 30_000),
      check: () => pool.query("select 1"),
    })
  : () => {};
if (kumaPushUrl) console.log("[pdca] 已启用 Kuma 推送心跳");

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[pdca] 收到 ${signal}，停止接收新请求`);
  stopHeartbeat();
  server.close(async (error) => {
    if (error) console.error(`[pdca] 关闭 HTTP 服务失败：${error.message}`);
    try {
      await pool.end();
    } catch (poolError) {
      console.error(`[pdca] 关闭连接池失败：${(poolError as Error).message}`);
    }
    process.exit(error ? 1 : 0);
  });
  setTimeout(() => {
    console.error("[pdca] 优雅停机超时，强制退出");
    process.exit(1);
  }, 10_000).unref();
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));


server.on("error", (error: Error) => {
  const code = (error as NodeJS.ErrnoException).code;

  if (code === "EADDRINUSE") {
    console.error(`[pdca] 端口 ${port} 已被占用，服务没有启动。`);
    console.error(`[pdca] 换端口：PowerShell 执行 $env:PORT=3001; 然后 npm run dev:server`);
    console.error(
      `[pdca] 或结束占用进程：Get-NetTCPConnection -LocalPort ${port} -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }`,
    );
  } else {
    console.error(`[pdca] 服务启动失败：${error.message}`);
  }

  process.exit(1);
});
