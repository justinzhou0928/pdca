import type {
  AdminAuditEntry,
  AdminOverview,
  AdminProject,
  AdminUser,
  ProjectVisibility,
} from "@pdca/shared";
import type { PgPool } from "../../infra/db.js";
import type { SessionUser } from "../../infra/http.js";
import { badRequest, forbidden, notFound } from "../../infra/errors.js";

function requirePlatformAdmin(user: SessionUser): void {
  if (user.role !== "admin") throw forbidden("需要平台管理员权限");
}

async function insertAudit(
  client: { query: PgPool["query"] },
  actorId: string,
  action: string,
  targetType: string,
  targetId: string,
  detail: unknown,
): Promise<void> {
  await client.query(
    `insert into app.admin_audit (actor_id, action, target_type, target_id, detail)
     values ($1, $2, $3, $4, $5)`,
    [actorId, action, targetType, targetId, JSON.stringify(detail)],
  );
}

export async function adminOverview(pool: PgPool, user: SessionUser): Promise<AdminOverview> {
  requirePlatformAdmin(user);
  const result = await pool.query<{
    users: string;
    projects: string;
    shared_projects: string;
    archived_projects: string;
  }>(
    `select
       (select count(*) from auth."user") as users,
       (select count(*) from app.projects where archived_at is null) as projects,
       (select count(*) from app.projects where archived_at is null and visibility = 'shared') as shared_projects,
       (select count(*) from app.projects where archived_at is not null) as archived_projects`,
  );
  const row = result.rows[0]!;
  return {
    users: Number(row.users),
    projects: Number(row.projects),
    sharedProjects: Number(row.shared_projects),
    archivedProjects: Number(row.archived_projects),
  };
}

export async function adminUsers(pool: PgPool, user: SessionUser): Promise<AdminUser[]> {
  requirePlatformAdmin(user);
  const result = await pool.query<{
    id: string;
    email: string;
    name: string;
    role: string | null;
    project_count: string;
    created_at: Date;
  }>(
    `select u.id, u.email, u.name, u.role,
            (select count(*) from app.project_members m where m.user_id = u.id) as project_count,
            u.created_at
       from auth."user" u
      order by u.created_at desc`,
  );
  return result.rows.map((row) => ({
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    projectCount: Number(row.project_count),
    createdAt: row.created_at.getTime(),
  }));
}

export async function adminProjects(pool: PgPool, user: SessionUser): Promise<AdminProject[]> {
  requirePlatformAdmin(user);
  const result = await pool.query<{
    id: string;
    name: string;
    owner_email: string;
    visibility: ProjectVisibility;
    member_count: string;
    archived_at: Date | null;
    created_at: Date;
    updated_at: Date;
  }>(
    `select p.id, p.name, u.email as owner_email, p.visibility,
            (select count(*) from app.project_members m where m.project_id = p.id) as member_count,
            p.archived_at, p.created_at, p.updated_at
       from app.projects p
       join auth."user" u on u.id = p.owner_id
      order by p.archived_at nulls first, p.updated_at desc`,
  );
  return result.rows.map((row) => ({
    id: row.id,
    name: row.name,
    ownerEmail: row.owner_email,
    visibility: row.visibility,
    memberCount: Number(row.member_count),
    archived: row.archived_at !== null,
    createdAt: row.created_at.getTime(),
    updatedAt: row.updated_at.getTime(),
  }));
}

export async function adminAuditLog(pool: PgPool, user: SessionUser): Promise<AdminAuditEntry[]> {
  requirePlatformAdmin(user);
  const result = await pool.query<{
    id: string;
    actor_email: string;
    action: string;
    target_type: string;
    target_id: string;
    detail: unknown;
    created_at: Date;
  }>(
    `select a.id, u.email as actor_email, a.action, a.target_type, a.target_id, a.detail, a.created_at
       from app.admin_audit a
       join auth."user" u on u.id = a.actor_id
      order by a.created_at desc, a.id desc
      limit 100`,
  );
  return result.rows.map((row) => ({
    id: Number(row.id),
    actorEmail: row.actor_email,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    detail: row.detail,
    createdAt: row.created_at.getTime(),
  }));
}

export async function setProjectArchived(
  pool: PgPool,
  user: SessionUser,
  projectId: string,
  archived: boolean,
): Promise<AdminProject> {
  requirePlatformAdmin(user);
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await client.query<{ id: string }>(
      "update app.projects set archived_at = $2, updated_at = now() where id = $1 returning id",
      [projectId, archived ? new Date() : null],
    );
    if (!result.rows[0]) throw notFound("项目不存在");
    await insertAudit(client, user.id, archived ? "project.archive" : "project.restore", "project", projectId, { archived });
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
  const projects = await adminProjects(pool, user);
  const project = projects.find((item) => item.id === projectId);
  if (!project) throw notFound("项目不存在");
  return project;
}

export async function transferProjectOwner(
  pool: PgPool,
  user: SessionUser,
  projectId: string,
  email: string,
): Promise<AdminProject> {
  requirePlatformAdmin(user);
  const normalized = email.trim().toLowerCase();
  const target = await pool.query<{ id: string; email: string }>(
    'select id, email from auth."user" where lower(email) = lower($1)',
    [normalized],
  );
  const targetUser = target.rows[0];
  if (!targetUser) throw badRequest("目标用户不存在，请先注册或登录一次");

  const client = await pool.connect();
  try {
    await client.query("begin");
    const project = await client.query<{ owner_id: string; name: string }>(
      "select owner_id, name from app.projects where id = $1 for update",
      [projectId],
    );
    const row = project.rows[0];
    if (!row) throw notFound("项目不存在");
    if (row.owner_id !== targetUser.id) {
      await client.query(
        "update app.projects set owner_id = $2, visibility = 'shared', updated_at = now() where id = $1",
        [projectId, targetUser.id],
      );
      await client.query(
        `insert into app.project_members (project_id, user_id, email, role, created_at)
         values ($1, $2, lower($3), 'owner', now())
         on conflict (project_id, email)
         do update set user_id = excluded.user_id, role = 'owner'`,
        [projectId, targetUser.id, targetUser.email],
      );
      await client.query(
        "update app.project_members set role = 'editor' where project_id = $1 and user_id = $2 and role = 'owner'",
        [projectId, row.owner_id],
      );
    }
    await insertAudit(client, user.id, "project.transfer", "project", projectId, { to: normalized });
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
  const projects = await adminProjects(pool, user);
  const project = projects.find((item) => item.id === projectId);
  if (!project) throw notFound("项目不存在");
  return project;
}
