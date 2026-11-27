import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "./http.js";
import type { PgPool } from "../db/pg/client.js";
import type { AdminAuditAction } from "../services/admin-audit-service.js";
import { recordAdminAuditAsPlatformAdmin } from "../services/admin-audit-service.js";
import { getSessionUser, type SessionUser } from "./session.js";

const ACTION_BY_PATH: Record<string, AdminAuditAction> = {
  "/admin/create-user": "user.create",
  "/admin/ban-user": "user.ban",
  "/admin/unban-user": "user.unban",
  "/admin/set-user-password": "user.reset_password",
  "/admin/revoke-user-sessions": "user.revoke_sessions",
};

/**
 * Better Auth 自带的 admin 端点不经过业务路由，这里在响应成功后补审计。
 * 只记录成功操作；审计写失败不回滚已完成的身份操作，但会打错误日志。
 */
export function adminAuditMiddleware(
  pool: PgPool,
  getSession: (headers: Headers) => Promise<SessionUser | null> = getSessionUser,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const requestClone = c.req.raw.clone();
    await next();

    const action = ACTION_BY_PATH[c.req.path.replace(/^\/api\/auth/, "")];
    if (!action || c.res.status < 200 || c.res.status >= 300) return;

    try {
      const actor = await getSession(c.req.raw.headers);
      if (!actor || actor.role !== "admin") return;

      const requestBody = (await requestClone.json().catch(() => null)) as
        | Record<string, unknown>
        | null;
      const responseBody = (await c.res.clone().json().catch(() => null)) as
        | Record<string, unknown>
        | null;
      const responseUser = responseBody?.user as
        | { id?: string; email?: string; name?: string }
        | undefined;

      const targetUserId =
        typeof requestBody?.userId === "string"
          ? requestBody.userId
          : responseUser?.id ?? null;
      const targetEmail =
        typeof requestBody?.email === "string"
          ? requestBody.email
          : typeof responseUser?.email === "string"
            ? responseUser.email
            : null;
      const detail: Record<string, unknown> = {};
      if (typeof requestBody?.name === "string") detail.name = requestBody.name;
      if (typeof requestBody?.banReason === "string" && requestBody.banReason.trim()) {
        detail.reason = requestBody.banReason.trim();
      }

      await recordAdminAuditAsPlatformAdmin(pool, {
        actorId: actor.id,
        actorEmail: actor.email,
        action,
        targetUserId,
        targetEmail,
        detail,
        ip: c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? c.req.header("x-real-ip") ?? null,
        userAgent: c.req.header("user-agent") ?? null,
      });
    } catch (error) {
      console.error("[admin-audit] 写入失败", error);
    }
  };
}