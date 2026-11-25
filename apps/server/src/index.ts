import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { getAppPool } from "./db/pg/client.js";
import { loadLocalEnv } from "./lib/env.js";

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
const app = createApp({ pool });

const server = serve({ fetch: app.fetch, hostname, port }, (info) => {
  console.log(`[pdca] 服务已启动：http://${hostname}:${info.port}/api/health`);
  console.log(`[pdca] 认证入口：http://${hostname}:${info.port}/api/auth/sign-in/email`);
});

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
