// e2e 只允许写测试库；配置错误时立即失败，避免污染 pdca 主库。
for (const key of ["APP_DATABASE_URL", "AUTH_DATABASE_URL"]) {
  const value = process.env[key];
  if (!value) throw new Error(`e2e 缺少 ${key}`);
  const name = new URL(value).pathname.replace(/^\//, "");
  if (name !== "pdca_test") {
    throw new Error(`e2e 的 ${key} 指向 ${name}，只允许 pdca_test`);
  }
}

// e2e 服务器入口：env 已由 playwright.config.ts 注入（APP_DATABASE_URL 指向 pdca_test）。
// Casdoor 用进程内 mock IdP 自动授权，e2e 不依赖外部身份服务或本地密码登录。
const { startMockIdp } = await import("./mock-idp.mjs");
const mock = await startMockIdp();
process.env.CASDOOR_URL = mock.baseUrl;
process.env.CASDOOR_CLIENT_ID = mock.clientId;
process.env.CASDOOR_CLIENT_SECRET = mock.clientSecret;
process.env.CASDOOR_ADMIN_ROLE = "pdca_admin";

await import("../apps/server/src/index.ts");
