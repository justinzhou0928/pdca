import { getAuth } from "../identity/auth.js";
import type { PgPool, ProjectContext } from "../../infra/db.js";
import type { SessionUser } from "../../infra/http.js";
import type { ProjectRole } from "@pdca/shared";

/** Better Auth session → local session user. */
export async function getSessionUser(pool: PgPool, headers: Headers): Promise<SessionUser | null> {
  const result = await getAuth(pool).api.getSession({ headers });
  if (!result) return null;
  const user = result.user as {
    id: string;
    email: string;
    name: string;
    role?: string | null;
    locale?: string | null;
  };
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role ?? null,
    locale: user.locale ?? null,
  };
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
 * Resolve the active project. An explicit project id must be a live project the user belongs to.
 * Without a header it only auto-selects when the user has exactly one live project.
 */
export async function resolveProject(
  pool: PgPool,
  user: SessionUser,
  projectId?: string | null,
): Promise<ResolvedSession | null> {
  if (projectId) {
    const result = await pool.query<MembershipRow>(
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

  const result = await pool.query<MembershipRow>(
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
