import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { randomUUID } from "node:crypto";
import { auth } from "./auth.js";
import type { PgPool } from "./db/pg/client.js";
import { errorHandler } from "./lib/http.js";
import { adminAuditMiddleware } from "./lib/admin-audit-middleware.js";
import type { AppEnv } from "./lib/http.js";
import { unauthorized, forbidden } from "./lib/errors.js";
import { resolveSession, getSessionUser, type SessionUser } from "./lib/session.js";
import { actionRoutes } from "./routes/actions.js";
import { adminRoutes } from "./routes/admin.js";
import { dashboardRoutes } from "./routes/dashboard.js";
import { dataRoutes } from "./routes/data.js";
import { itemRoutes } from "./routes/items.js";

export interface AppDeps {
  pool: PgPool;
  /** 会话解析，测试可注入假会话 */
  getSessionUser?: (headers: Headers) => Promise<SessionUser | null>;
}

export function createApp(deps: AppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  const getSession = deps.getSessionUser ?? getSessionUser;

  app.onError(errorHandler);
  app.notFound((c) =>
    c.json({ error: { code: "NOT_FOUND", message: "接口不存在" } }, 404),
  );

  // API 统一安全响应头；静态页面由 nginx 托管，部署侧还应补 HSTS 等代理层头。
  app.use("*", secureHeaders());

  // 轻量请求可观测性：为每个请求生成关联 ID，只记录慢请求与 5xx，避免日志刷屏。
  app.use("*", async (c, next) => {
    const requestId = randomUUID();
    const startedAt = Date.now();
    c.header("X-Request-Id", requestId);
    await next();
    const elapsed = Date.now() - startedAt;
    if (elapsed >= 1000 || c.res.status >= 500) {
      console.log(
        `[http] ${c.req.method} ${c.req.path} ${c.res.status} ${elapsed}ms request_id=${requestId}`,
      );
    }
  });

  // Better Auth：/api/auth/*（登录、登出、会话、管理员建号等）
  app.use("/api/auth/admin/*", adminAuditMiddleware(deps.pool, getSession));
  app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));

  const api = new Hono<AppEnv>();

  // 暴露当前库名：e2e 用它断言跑在测试库上，防止残留进程占用端口时误写主库。
  api.get("/health", async (c) => {
    const result = await deps.pool.query<{ name: string }>("select current_database() as name");
    return c.json({ status: "ok", time: Date.now(), database: result.rows[0]?.name ?? null });
  });

  api.use("*", async (c, next) => {
    const user = await getSession(c.req.raw.headers);
    if (!user) throw unauthorized();

    const resolved = await resolveSession(deps.pool, user);
    if (!resolved) throw forbidden("NO_TENANT", "账号还没有可用的个人租户，请联系管理员");

    c.set("pdca", { pool: deps.pool, ctx: resolved.ctx, user: resolved.user });
    return next();
  });

  api.route("/items", itemRoutes());
  api.route("/admin", adminRoutes());
  api.route("/actions", actionRoutes());
  api.route("/dashboard", dashboardRoutes());
  api.route("/", dataRoutes());

  app.route("/api", api);

  return app;
}
