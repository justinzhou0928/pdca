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
await import("../apps/server/src/index.ts");
