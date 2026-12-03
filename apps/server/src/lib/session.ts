import { auth } from "../auth.js";
import type { PgPool, ProjectContext, ProjectRole } from "../db/pg/client.js";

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
  ctx: ProjectContext;
}

interface MembershipRow {
  id: string;
  owner_id: string;
  role: string | null;
}

function toContext(row: MembershipRow, userId: string): ProjectContext {
  const role: ProjectRole =
    row.owner_id === userId
      ? "owner"
      : row.role === "editor" || row.role === "viewer"
        ? row.role
        : "viewer";
  return { projectId: row.id, userId, role };
}

/**
 * 解析当前请求的项目。显式传 projectId 时校验成员关系；
 * 未传时仅在用户恰好只有一个项目时自动选中，避免多项目误写。
 */
export async function resolveProject(
  membershipPool: PgPool,
  user: SessionUser,
  projectId?: string | null,
): Promise<ResolvedSession | null> {
  if (projectId) {
    const result = await membershipPool.query<MembershipRow>(
      `select p.id, p.owner_id, pm.role
         from app.projects p
         left join app.project_members pm
           on pm.project_id = p.id and pm.user_id = $2
        where p.id = $1
          and p.archived_at is null
          and (p.owner_id = $2 or (p.visibility = 'shared' and pm.user_id is not null))
        limit 1`,
      [projectId, user.id],
    );
    const row = result.rows[0];
    return row ? { user, ctx: toContext(row, user.id) } : null;
  }

  const result = await membershipPool.query<MembershipRow>(
    `select p.id, p.owner_id, pm.role
       from app.projects p
       left join app.project_members pm
         on pm.project_id = p.id and pm.user_id = $1
      where p.archived_at is null
        and (p.owner_id = $1 or (p.visibility = 'shared' and pm.user_id is not null))
      order by p.created_at
      limit 2`,
    [user.id],
  );
  if (result.rows.length !== 1) return null;
  return { user, ctx: toContext(result.rows[0]!, user.id) };
}