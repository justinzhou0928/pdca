import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "@playwright/test";

/**
 * e2e 跑在 PG 测试库（pdca_test）上：
 * - 服务端注入 APP_DATABASE_URL = APP_DATABASE_URL_TEST；
 * - Casdoor 用进程内 mock IdP 自动授权，登录链路仍走真实的 OAuth 回调；
 * - 用例通过 /login 页面登录，数据按 e2e 用户个人租户隔离累积，可重复运行。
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
export default defineConfig({
  testDir: "./e2e",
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
