import { count, eq, inArray } from "drizzle-orm";
import type { PgDb, PgPool } from "../db/pg/client.js";
import { withPlatformAdmin } from "../db/pg/client.js";
import { member, organization, user } from "../db/pg/auth-schema.js";
import { actions, items, logs, reviews } from "../db/pg/schema.js";
import { conflict, notFound } from "../lib/errors.js";

export interface DeletionCounts {
  items: number;
  logs: number;
  reviews: number;
  actions: number;
  total: number;
}

export interface DeletionOrganization {
  id: string;
  name: string;
  slug: string;
}

export interface DeletionPreview {
  user: { id: string; email: string; name: string; role: string | null };
  personalOrganizations: DeletionOrganization[];
  teamOrganizations: DeletionOrganization[];
  counts: DeletionCounts;
  requiresForce: boolean;
  canDelete: boolean;
  reason: string | null;
}

export interface DeleteUserResult extends DeletionCounts {
  userId: string;
  email: string;
  organizations: number;
}

function numberFrom(row: { n: number | string } | undefined): number {
  return row ? Number(row.n) : 0;
}

async function loadTarget(db: PgDb, targetId: string) {
  const rows = await db
    .select({ id: user.id, email: user.email, name: user.name, role: user.role })
    .from(user)
    .where(eq(user.id, targetId))
    .limit(1);
  const target = rows[0];
  if (!target) throw notFound("用户不存在");
  return target;
}

async function loadOrganizations(db: PgDb, targetId: string): Promise<DeletionOrganization[]> {
  return db
    .select({ id: organization.id, name: organization.name, slug: organization.slug })
    .from(member)
    .innerJoin(organization, eq(member.organizationId, organization.id))
    .where(eq(member.userId, targetId));
}

async function loadCounts(db: PgDb, tenantIds: string[]): Promise<DeletionCounts> {
  if (tenantIds.length === 0) {
    return { items: 0, logs: 0, reviews: 0, actions: 0, total: 0 };
  }

  const [itemRow] = await db
    .select({ n: count() })
    .from(items)
    .where(inArray(items.tenantId, tenantIds));
  const [logRow] = await db
    .select({ n: count() })
    .from(logs)
    .where(inArray(logs.tenantId, tenantIds));
  const [reviewRow] = await db
    .select({ n: count() })
    .from(reviews)
    .where(inArray(reviews.tenantId, tenantIds));
  const [actionRow] = await db
    .select({ n: count() })
    .from(actions)
    .where(inArray(actions.tenantId, tenantIds));

  const counts = {
    items: numberFrom(itemRow),
    logs: numberFrom(logRow),
    reviews: numberFrom(reviewRow),
    actions: numberFrom(actionRow),
  };
  return { ...counts, total: counts.items + counts.logs + counts.reviews + counts.actions };
}

async function loadDeletionState(db: PgDb, actorId: string, targetId: string) {
  const target = await loadTarget(db, targetId);
  const orgs = await loadOrganizations(db, targetId);
  const personalOrganizations = orgs.filter((org) => org.slug.startsWith("personal-"));
  const teamOrganizations = orgs.filter((org) => !org.slug.startsWith("personal-"));
  const counts = await loadCounts(
    db,
    personalOrganizations.map((org) => org.id),
  );

  let reason: string | null = null;
  if (actorId === targetId) {
    reason = "不能删除自己";
  } else if (teamOrganizations.length > 0) {
    reason = "该用户属于团队空间，请先转移所有权或移除成员";
  } else if (target.role === "admin") {
    const [adminRow] = await db
      .select({ n: count() })
      .from(user)
      .where(eq(user.role, "admin"));
    if (numberFrom(adminRow) <= 1) reason = "不能删除最后一个平台管理员";
  }

  return { target, personalOrganizations, teamOrganizations, counts, reason };
}

/** 删除前预览：只读，供前端展示数据量并做二次确认。 */
export async function previewUserDeletion(
  pool: PgPool,
  actorId: string,
  targetId: string,
): Promise<DeletionPreview> {
  return withPlatformAdmin(pool, actorId, async (db) => {
    const state = await loadDeletionState(db, actorId, targetId);
    return {
      user: state.target,
      personalOrganizations: state.personalOrganizations,
      teamOrganizations: state.teamOrganizations,
      counts: state.counts,
      requiresForce: state.counts.total > 0,
      canDelete: state.reason === null,
      reason: state.reason,
    };
  });
}

/**
 * 删除用户：先处理个人空间业务数据，再删租户关系，最后删 auth user。
 * 必须有 force 才会清空有数据的个人空间；团队空间一律拒绝。
 */
export async function deleteUser(
  pool: PgPool,
  actorId: string,
  targetId: string,
  force: boolean,
): Promise<DeleteUserResult> {
  return withPlatformAdmin(pool, actorId, async (db) => {
    const state = await loadDeletionState(db, actorId, targetId);

    if (state.reason === "不能删除自己") {
      throw conflict("CANNOT_DELETE_SELF", state.reason);
    }
    if (state.teamOrganizations.length > 0) {
      throw conflict("USER_IN_TEAM", state.reason ?? "该用户属于团队空间");
    }
    if (state.reason === "不能删除最后一个平台管理员") {
      throw conflict("LAST_ADMIN", state.reason);
    }
    if (state.counts.total > 0 && !force) {
      throw conflict(
        "USER_HAS_DATA",
        `该用户还有 ${state.counts.total} 条业务数据，确认强制清空后才能删除`,
      );
    }

    const tenantIds = state.personalOrganizations.map((org) => org.id);

    if (tenantIds.length > 0) {
      // 先删叶子表，再删事项，最后删租户；外键 RESTRICT 会保护漏删。
      await db.delete(actions).where(inArray(actions.tenantId, tenantIds));
      await db.delete(logs).where(inArray(logs.tenantId, tenantIds));
      await db.delete(reviews).where(inArray(reviews.tenantId, tenantIds));
      await db.delete(items).where(inArray(items.tenantId, tenantIds));
      await db.delete(organization).where(inArray(organization.id, tenantIds));
    }

    // user 删除会级联 session / account / verification / 残留 member / invitation
    await db.delete(user).where(eq(user.id, targetId));

    return {
      userId: targetId,
      email: state.target.email,
      organizations: tenantIds.length,
      ...state.counts,
    };
  });
}