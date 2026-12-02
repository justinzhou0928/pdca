import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "@playwright/test";

/**
 * e2e 跑在 PG 测试库（pdca_test）上：
 * - 服务端注入 APP_DATABASE_URL = APP_DATABASE_URL_TEST；
 * - 登录账号用 .env.local 或 CI 环境变量里的 BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD；
 * - 用例通过 /login 页面登录，数据按 admin 个人租户隔离累积，可重复运行。
 */
const envFile = path.resolve(".env.local");
const env: Record<string, string> = {};
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (match) {
      const [, key, value] = match;
      if (key !== undefined && value !== undefined) env[key] = value.trim();
    }
  }
}

for (const [key, value] of Object.entries(env)) {
  if (process.env[key] === undefined) process.env[key] = value;
}

const appTestUrl = env.APP_DATABASE_URL_TEST ?? process.env.APP_DATABASE_URL_TEST;
if (!appTestUrl) {
  throw new Error("e2e 需要 APP_DATABASE_URL_TEST（.env.local 或环境变量，指向 pdca_test）");
}
const authTestUrl = env.AUTH_DATABASE_URL_TEST ?? process.env.AUTH_DATABASE_URL_TEST;
if (!authTestUrl) {
  throw new Error("e2e 需要 AUTH_DATABASE_URL_TEST（.env.local 或环境变量，指向 pdca_auth）");
}
const adminEmail = env.BOOTSTRAP_ADMIN_EMAIL ?? process.env.BOOTSTRAP_ADMIN_EMAIL;
const adminPassword = env.BOOTSTRAP_ADMIN_PASSWORD ?? process.env.BOOTSTRAP_ADMIN_PASSWORD;
if (!adminEmail || !adminPassword) {
  throw new Error("e2e 需要 BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD");
}

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 6_000 },
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:5173",
    // 本机用已安装的 Chrome；CI 用 Playwright 自带 Chromium，避免 runner 没有 Chrome。
    channel: process.env.CI ? undefined : "chrome",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: "node --import tsx e2e/start-server.mjs",
      url: "http://127.0.0.1:3000/api/health",
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        APP_DATABASE_URL: appTestUrl,
        AUTH_DATABASE_URL: authTestUrl,
        BETTER_AUTH_SECRET: env.BETTER_AUTH_SECRET ?? process.env.BETTER_AUTH_SECRET ?? "",
        BETTER_AUTH_URL: "http://127.0.0.1:3000",
        // e2e 始终用本地应急登录，避免生产把 AUTH_LOCAL_LOGIN 设为 0 后无法跑用例。
        AUTH_LOCAL_LOGIN: "1",
        PORT: "3000",
      },
    },
    {
      command: "node node_modules/vite/bin/vite.js apps/web",
      url: "http://127.0.0.1:5173",
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
