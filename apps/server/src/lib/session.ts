import { and, eq, like } from "drizzle-orm";
import { auth } from "../auth.js";
import {
  withTenant,
  type PgPool,
  type TenantContext,
} from "../db/pg/client.js";
import { member, organization } from "../db/pg/auth-schema.js";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: string | null;
}

/** 默认会话解析：Better Auth（cookie → session → user）。 */
export async function getSessionUser(headers: Headers): Promise<SessionUser | null> {
  const result = await auth.api.getSession({ headers });
  if (!result) return null;
  const user = result.user as { id: string; email: string; name: string; role?: string | null };
  return { id: user.id, email: user.email, name: user.name, role: user.role ?? null };
}

export interface ResolvedSession {
  user: SessionUser;
  ctx: TenantContext;
}

/**
 * 解析当前用户所属租户（阶段 1：个人租户）。
 * 用 Better Auth organization 的 member / organization 表解析个人空间，
 * 查询条件锁定为会话用户本人。
 */
export async function resolveSession(
  pool: PgPool,
  user: SessionUser,
): Promise<ResolvedSession | null> {
  const membership = await withTenant(
    pool,
    { tenantId: "", userId: user.id, isPlatformAdmin: false },
    async (db) => {
      const rows = await db
        .select({ tenantId: organization.id })
        .from(member)
        .innerJoin(organization, eq(member.organizationId, organization.id))
        .where(
          and(eq(member.userId, user.id), like(organization.slug, "personal-%")),
        )
        .limit(1);
      return rows[0]?.tenantId ?? null;
    },
  );

  if (!membership) return null;

  return {
    user,
    // 业务请求永远只带自己的租户上下文；跨租户读取只允许在账号维护的显式提权路径里发生。
    ctx: { tenantId: membership, userId: user.id, isPlatformAdmin: false },
  };
}
