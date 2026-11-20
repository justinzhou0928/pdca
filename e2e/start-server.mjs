// e2e 服务器入口：env 已由 playwright.config.ts 注入（APP_DATABASE_URL 指向 pdca_test）。
await import("../apps/server/src/index.ts");
