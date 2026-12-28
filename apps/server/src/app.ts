import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { secureHeaders } from "hono/secure-headers";
import { randomUUID } from "node:crypto";
import { auth, authMethods } from "./modules/identity/auth.js";
import type { PgPool } from "./infra/db.js";
import { errorHandler, runIn, zodHook, type AppEnv, type SessionUser } from "./infra/http.js";
import { AppError, unauthorized } from "./infra/errors.js";
import { getSessionUser, resolveProject } from "./modules/access/session.js";
import { accessRoutes } from "./modules/access/routes.js";
import { acceptInvite, getProject } from "./modules/access/service.js";
import { acceptInviteSchema } from "./modules/access/schemas.js";
import { objectiveRoutes } from "./modules/objectives/routes.js";
import { workRoutes } from "./modules/work/routes.js";
import { insightsRoutes } from "./modules/insights/routes.js";
import { exportAll } from "./modules/insights/export-service.js";
import { platformRoutes } from "./modules/platform/routes.js";
import { calendarRoutes, reminderRoutes } from "./modules/calendar/routes.js";
import { mountWebAssets } from "./infra/web-static.js";
import { desktopBootstrap, desktopSessionRoutes, isDesktopRuntime } from "./modules/identity/desktop-session.js";
import type { RuntimeStatus } from "@pdca/shared";

export interface AppDeps {
  pool: PgPool;
  getSessionUser?: (headers: Headers) => Promise<SessionUser | null>;
  /** Built web directory; when set, the API process also serves the SPA. */
  webDir?: string | null;
}

export function createApp(deps: AppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  const getSession = deps.getSessionUser ?? getSessionUser;
  const desktop = desktopBootstrap();

  app.onError(errorHandler);
  app.notFound((c) =>
    c.json({ error: { code: "NOT_FOUND", message: "接口不存在" } }, 404),
  );
  app.use("*", secureHeaders());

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

  // Better Auth owns identity. Its callback/session endpoints are not project-scoped.
  app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));

  // The Tauri WebView cannot inherit a Node-side session. Desktop builds opt in with a
  // per-launch bearer token and a loopback-only URL to establish the local session.
  if (desktop) {
    app.route("/api/desktop", desktopSessionRoutes(desktop));
  }

  const api = new Hono<AppEnv>();

  api.get("/health", async (c) => {
    const result = await deps.pool.query<{ name: string }>("select current_database() as name");
    return c.json({ status: "ok", time: Date.now(), database: result.rows[0]?.name ?? null });
  });

  // Public capability discovery for the login page. Booleans only; no provider secrets.
  api.get("/auth-methods", (c) => c.json(authMethods));
  // Tells the SPA that first-run database setup is already complete.
  api.get("/setup/status", (c) =>
    c.json({ setupRequired: false, desktop: isDesktopRuntime() } satisfies RuntimeStatus),
  );

  api.use("*", async (c, next) => {
    const user = await getSession(c.req.raw.headers);
    if (!user) throw unauthorized();
    c.set("user", user);
    await next();
  });

  // Routes registered before the project middleware are not project-scoped:
  // project selection/membership and platform admin operate across projects.
  api.route("/projects", accessRoutes(deps.pool));
  api.route("/admin", platformRoutes(deps.pool));
  api.post(
    "/invites/accept",
    zValidator("json", acceptInviteSchema, zodHook),
    async (c) => c.json(await acceptInvite(deps.pool, c.var.user, c.req.valid("json").token)),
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
  api.route("/dashboard", insightsRoutes());
  api.route("/calendar", calendarRoutes());
  api.route("/reminders", reminderRoutes());

  api.get("/export", async (c) => {
    const detail = await getProject(deps.pool, c.var.user, c.var.pdca.ctx.projectId);
    return c.json(await runIn(c, (db) => exportAll(db, detail.project)));
  });

  app.route("/api", api);
  if (deps.webDir) mountWebAssets(app, deps.webDir);
  return app;
}
