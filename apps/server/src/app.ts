import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { bodyLimit } from "hono/body-limit";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { isLoopbackIp, normalizeClientIpHeaders, resolveClientIp } from "./infra/client-ip.js";
import { readServerConfig } from "./infra/config.js";
import { logger } from "./infra/logger.js";
import { httpRequestDurationSeconds, httpRequestsTotal, renderMetrics } from "./infra/metrics.js";
import { authMethods, getAuth } from "./modules/identity/auth.js";
import { identityRoutes } from "./modules/identity/preferences.js";
import type { PgPool } from "./infra/db.js";
import { errorHandler, runIn, zodHook, type AppEnv, type SessionUser } from "./infra/http.js";
import { AppError, unauthorized } from "./infra/errors.js";
import { getSessionUser, resolveProject } from "./modules/access/session.js";
import { accessRoutes } from "./modules/access/routes.js";
import { acceptInvite, getProject, hasPendingInviteForEmail } from "./modules/access/service.js";
import { acceptInviteSchema } from "./modules/access/schemas.js";
import { objectiveRoutes } from "./modules/objectives/routes.js";
import { workRoutes } from "./modules/work/routes.js";
import { recurringSeriesRoutes } from "./modules/work/series-routes.js";
import { insightsRoutes } from "./modules/insights/routes.js";
import { exportAll } from "./modules/insights/export-service.js";
import { platformRoutes } from "./modules/platform/routes.js";
import { acceptProjectTransfer } from "./modules/platform/transfer-service.js";
import { acceptTransferSchema } from "./modules/platform/schemas.js";
import { calendarRoutes, reminderRoutes } from "./modules/calendar/routes.js";
import { mountWebAssets } from "./infra/web-static.js";
import {
  desktopBootstrap,
  desktopSessionRoutes,
  isDesktopRuntime,
} from "./modules/identity/desktop-session.js";
import path from "node:path";
import type { RuntimeStatus } from "@pdca/shared";

/** Read the sign-up email without consuming the original request body. */
async function signUpRequestEmail(request: Request): Promise<string | null> {
  try {
    const payload = (await request.clone().json()) as { email?: unknown };
    return typeof payload.email === "string" ? payload.email.trim().toLowerCase() || null : null;
  } catch {
    return null;
  }
}

export interface AppDeps {
  pool: PgPool;
  getSessionUser?: (headers: Headers) => Promise<SessionUser | null>;
  /** Built web directory; when set, the API process also serves the SPA. */
  webDir?: string | null;
}

export function createApp(deps: AppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  const getSession =
    deps.getSessionUser ?? ((headers: Headers) => getSessionUser(deps.pool, headers));
  const desktop = desktopBootstrap();
  const config = readServerConfig();
  const exactTrustedOrigins = new Set(
    config.trustedOrigins.filter((origin) => !origin.includes("*")),
  );
  const isAllowedOrigin = (origin: string): boolean => {
    if (exactTrustedOrigins.has(origin)) return true;
    if (!isDesktopRuntime()) return false;
    try {
      const parsed = new URL(origin);
      return parsed.protocol === "http:" && parsed.hostname === "127.0.0.1" && parsed.port !== "";
    } catch {
      return false;
    }
  };

  app.onError(errorHandler);
  app.notFound((c) => c.json({ error: { code: "NOT_FOUND", message: "接口不存在" } }, 404));
  app.use("*", async (c, next) => {
    const requestId = randomUUID();
    c.set("requestId", requestId);
    c.header("X-Request-Id", requestId);
    const startedAt = Date.now();
    let status = 500;
    try {
      await next();
      status = c.res.status;
    } catch (error) {
      if (error instanceof AppError) status = error.status;
      else if (error instanceof HTTPException) status = error.status;
      throw error;
    } finally {
      const durationMs = Date.now() - startedAt;
      let route = c.req.path;
      try {
        route = c.req.routePath || route;
      } catch {
        // Fall back to the concrete path for unmatched requests.
      }
      const userId = (c.var as { user?: SessionUser }).user?.id;
      logger.info(
        {
          event: "http_request",
          requestId,
          method: c.req.method,
          route,
          status,
          durationMs,
          userId,
        },
        "http_request",
      );
      const labels = {
        method: c.req.method,
        route,
        status: String(status),
      };
      httpRequestsTotal.inc(labels);
      httpRequestDurationSeconds.observe(labels, durationMs / 1000);
    }
  });
  app.use(
    "*",
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'"],
        scriptSrc: ["'self'"],
        scriptSrcAttr: ["'none'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "blob:"],
        fontSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
      },
    }),
  );
  app.use("/api/*", csrf({ origin: isAllowedOrigin, secFetchSite: "same-origin" }));
  app.use(
    "/api/*",
    bodyLimit({
      maxSize: 1024 * 1024,
      onError: (c) =>
        c.json({ error: { code: "PAYLOAD_TOO_LARGE", message: "请求内容过大" } }, 413),
    }),
  );
  app.use(
    "/api/auth/*",
    bodyLimit({
      maxSize: 64 * 1024,
      onError: (c) =>
        c.json({ error: { code: "PAYLOAD_TOO_LARGE", message: "请求内容过大" } }, 413),
    }),
  );

  // Better Auth owns identity. Its callback/session endpoints are not project-scoped.
  app.on(["GET", "POST"], "/api/auth/*", async (c) => {
    if (isDesktopRuntime() && c.req.path.startsWith("/api/auth/sign-up")) {
      return c.json({ error: { code: "FORBIDDEN", message: "桌面版只允许本地账号登录" } }, 403);
    }
    if (!config.allowRegistration && c.req.path.startsWith("/api/auth/sign-up")) {
      const invitedEmail = await signUpRequestEmail(c.req.raw);
      const invited = invitedEmail
        ? await hasPendingInviteForEmail(deps.pool, invitedEmail)
        : false;
      if (!invited) {
        return c.json(
          {
            error: {
              code: "SIGN_UP_DISABLED",
              message: "当前实例已关闭自助注册，请使用有效的项目邀请链接注册，或联系管理员",
            },
          },
          403,
        );
      }
    }
    const headers = normalizeClientIpHeaders(c, config.trustedProxyCidrs);
    return getAuth(deps.pool).handler(new Request(c.req.raw, { headers }));
  });

  // The Tauri WebView cannot inherit a Node-side session. Desktop builds opt in with a
  // per-launch bearer token and a loopback-only URL to establish the local session.
  if (desktop) {
    app.route("/api/desktop", desktopSessionRoutes(desktop, deps.pool));
  }

  app.get("/metrics", async (c) => {
    const clientIp = resolveClientIp(c, config.trustedProxyCidrs);
    let allowed = isLoopbackIp(clientIp);
    if (config.metricsToken) {
      const authorization = c.req.header("authorization") ?? "";
      const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
      const expectedDigest = createHash("sha256").update(config.metricsToken).digest();
      const suppliedDigest = createHash("sha256").update(supplied).digest();
      allowed = timingSafeEqual(expectedDigest, suppliedDigest);
    }
    if (!allowed) return c.json({ error: { code: "NOT_FOUND", message: "接口不存在" } }, 404);
    const metrics = await renderMetrics();
    return c.body(metrics.body, 200, { "content-type": metrics.contentType });
  });

  const api = new Hono<AppEnv>();

  api.get("/health", async (c) => {
    try {
      const result = await deps.pool.query<{ name: string }>("select current_database() as name");
      const challenge = c.req.query("challenge");
      const proof =
        desktop && challenge
          ? createHmac("sha256", desktop.token).update(`pdca-health:${challenge}`).digest("hex")
          : null;
      return c.json({
        status: "ok",
        time: Date.now(),
        database: result.rows[0]?.name ?? null,
        ...(proof ? { proof } : {}),
      });
    } catch (error) {
      logger.error(
        { event: "health_failed", requestId: c.get("requestId"), err: error },
        "health check failed",
      );
      return c.json({ status: "unavailable", time: Date.now() }, 503);
    }
  });
  api.get("/livez", (c) => c.json({ status: "ok", time: Date.now() }));
  api.get("/readyz", async (c) => {
    try {
      await deps.pool.query("select 1");
      return c.json({ status: "ready", time: Date.now() });
    } catch (error) {
      logger.error(
        { event: "readiness_failed", requestId: c.get("requestId"), err: error },
        "readiness failed",
      );
      return c.json({ status: "not_ready", time: Date.now() }, 503);
    }
  });

  // Public capability discovery for the login page. Booleans only; no provider secrets.
  api.get("/auth-methods", (c) => c.json(authMethods));
  // Tells the SPA that first-run database setup is already complete.
  api.get("/setup/status", (c) => {
    const desktop = isDesktopRuntime();
    const pgliteDir = process.env.PDCA_DATA_DIR?.trim();
    const dataDir = desktop && pgliteDir ? path.dirname(path.resolve(pgliteDir)) : undefined;
    return c.json({
      setupRequired: false,
      desktop,
      defaultLocale: config.defaultLocale,
      ...(dataDir ? { dataDir, logDir: path.join(dataDir, "logs") } : {}),
    } satisfies RuntimeStatus);
  });

  api.use("*", async (c, next) => {
    const user = await getSession(c.req.raw.headers);
    if (!user) throw unauthorized();
    c.set("user", user);
    await next();
  });

  api.route("/", identityRoutes(deps.pool));

  // Routes registered before the project middleware are not project-scoped:
  // project selection/membership and platform admin operate across projects.
  api.route("/projects", accessRoutes(deps.pool));
  api.route("/admin", platformRoutes(deps.pool));
  api.post("/invites/accept", zValidator("json", acceptInviteSchema, zodHook), async (c) =>
    c.json(await acceptInvite(deps.pool, c.var.user, c.req.valid("json").token)),
  );
  api.post("/transfers/accept", zValidator("json", acceptTransferSchema, zodHook), async (c) =>
    c.json(await acceptProjectTransfer(deps.pool, c.var.user, c.req.valid("json").token)),
  );

  // Everything below this line requires a resolved, live project the current user belongs to.
  api.use("*", async (c, next) => {
    const user = c.var.user;
    const projectId = c.req.header("x-project-id")?.trim() || undefined;
    const resolved = await resolveProject(deps.pool, user, projectId);
    if (!resolved) {
      throw new AppError("NO_PROJECT", "请选择有权访问的项目", 403);
    }
    c.set("pdca", { pool: deps.pool, ctx: resolved.ctx });
    await next();
  });

  api.route("/objectives", objectiveRoutes());
  api.route("/work-items", workRoutes());
  api.route("/recurring-series", recurringSeriesRoutes());
  api.route("/dashboard", insightsRoutes());
  api.route("/calendar", calendarRoutes());
  api.route("/reminders", reminderRoutes());

  api.get("/export", async (c) => {
    const detail = await getProject(deps.pool, c.var.user, c.var.pdca.ctx.projectId);
    return c.json(await runIn(c, (db) => exportAll(db, detail)));
  });

  app.route("/api", api);
  if (deps.webDir) mountWebAssets(app, deps.webDir);
  return app;
}
