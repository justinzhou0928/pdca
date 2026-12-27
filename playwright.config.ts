import path from "node:path";
import { defineConfig } from "@playwright/test";

/**
 * E2E 默认使用独立的 PGlite 数据目录（data/e2e-pglite），无需安装 PostgreSQL。
 * 每次运行开始前会清空该目录；登录使用 Better Auth 本地邮箱密码，每个用例注册独立账号。
 */
const e2eDataDir = path.resolve("data", "e2e-pglite");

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
        // 强制使用内置 PGlite，即使外部环境里配置了 DATABASE_URL。
        DATABASE_URL: "",
        PDCA_DATA_DIR: e2eDataDir,
        PDCA_E2E_RESET: "1",
        BETTER_AUTH_SECRET: "pdca-e2e-secret-0123456789abcdef",
        BETTER_AUTH_URL: "http://127.0.0.1:3000",
        PORT: "3000",
        TZ: "Asia/Shanghai",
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
