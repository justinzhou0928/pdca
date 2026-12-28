import path from "node:path";
import { defineConfig } from "@playwright/test";
import { e2eSetupToken } from "./e2e/bootstrap";

/**
 * E2E 默认使用独立的 PGlite 数据目录（data/e2e-pglite），无需安装 PostgreSQL。
 * 每次运行开始前会清空该目录；登录使用 Better Auth 本地邮箱密码，每个用例注册独立账号。
 * 如果 3000/5173 被开发服务器占用，可用 PDCA_E2E_API_PORT / PDCA_E2E_WEB_PORT 指定备用端口。
 */
const e2eDataDir = path.resolve("data", "e2e-pglite");
const apiPort = Number(process.env.PDCA_E2E_API_PORT ?? 3000);
const webPort = Number(process.env.PDCA_E2E_WEB_PORT ?? 5173);
const apiUrl = `http://127.0.0.1:${apiPort}`;
const webUrl = `http://127.0.0.1:${webPort}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 6_000 },
  reporter: [["list"]],
  use: {
    baseURL: webUrl,
    // E2E 服务端在 playwright.config.ts 的 webServer.env 中固定使用 Asia/Shanghai。
    // 浏览器默认跟随 runner 的 UTC 时区时，日期输入和“今天”会与业务时区错位；
    // 固定浏览器时区/语言让日期断言在本地和 CI 都可复现。
    timezoneId: "Asia/Shanghai",
    locale: "zh-CN",
    // 本机用已安装的 Chrome；CI 用 Playwright 自带 Chromium，避免 runner 没有 Chrome。
    channel: process.env.CI ? undefined : "chrome",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: "node --import tsx e2e/start-server.mjs",
      url: `${apiUrl}/api/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        // 强制使用内置 PGlite，即使外部环境里配置了 DATABASE_URL。
        DATABASE_URL: "",
        PDCA_DATA_DIR: e2eDataDir,
        PDCA_E2E_RESET: "1",
        BETTER_AUTH_SECRET: "pdca-e2e-secret-0123456789abcdef",
        BETTER_AUTH_URL: apiUrl,
        PDCA_SETUP_TOKEN: e2eSetupToken,
        // The browser origin (webUrl) calls Better Auth through the Vite proxy.
        EXTRA_TRUSTED_ORIGINS: webUrl,
        PORT: String(apiPort),
        TZ: "Asia/Shanghai",
      },
    },
    {
      command: `node node_modules/vite/bin/vite.js apps/web --port ${webPort} --strictPort`,
      url: webUrl,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        PDCA_API_PROXY_TARGET: apiUrl,
      },
    },
  ],
});
