import { randomUUID } from "node:crypto";
import type { PgPool } from "../db/pg/client.js";
import { AppError } from "../lib/errors.js";
import type { SessionUser } from "../lib/session.js";

export type ProjectRole = "owner" | "editor" | "viewer";
export type ProjectVisibility = "private" | "shared";

export interface ProjectSummary {
  id: string;
  name: string;
  visibility: ProjectVisibility;
  role: ProjectRole;
  ownerId: string;
  memberCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface ProjectMember {
  id: string;
  email: string;
  role: ProjectRole;
  userId: string | null;
  createdAt: number;
}

/** 把待认领邀请绑定到刚登录的用户，只处理仍然存在的共享项目。 */
async function claimInvites(pool: PgPool, user: SessionUser): Promise<void> {
  await pool.query(
    `update app.project_members pm
        set user_id = $1
       from app.projects p
      where pm.project_id = p.id
        and pm.user_id is null
        and lower(pm.email) = lower($2)
        and p.visibility = 'shared'`,
    [user.id, user.email],
  );
}

export async function listProjects(pool: PgPool, user: SessionUser): Promise<ProjectSummary[]> {
  await claimInvites(pool, user);
  const result = await pool.query<{
    id: string;
    name: string;
    visibility: ProjectVisibility;
    owner_id: string;
    role: ProjectRole | null;
    member_count: string;
    created_at: Date;
    updated_at: Date;
  }>(
    `select p.id, p.name, p.visibility, p.owner_id, pm.role,
            (select count(*) from app.project_members m where m.project_id = p.id) as member_count,
            p.created_at, p.updated_at
       from app.projects p
       left join app.project_members pm
         on pm.project_id = p.id and pm.user_id = $1
      where p.archived_at is null
        and (p.owner_id = $1 or (p.visibility = 'shared' and pm.user_id is not null))
      order by p.updated_at desc`,
    [user.id],
  );

  return result.rows.map((row) => ({
    id: row.id,
    name: row.name,
    visibility: row.visibility,
    role: row.owner_id === user.id ? "owner" : row.role ?? "viewer",
    ownerId: row.owner_id,
    memberCount: Number(row.member_count),
    createdAt: row.created_at.getTime(),
    updatedAt: row.updated_at.getTime(),
  }));
}

export async function createProject(pool: PgPool, user: SessionUser, name: string): Promise<ProjectSummary> {
  const id = randomUUID();
  const now = new Date();
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(
      `insert into app.projects (id, name, owner_id, visibility, created_at, updated_at)
       values ($1, $2, $3, 'private', $4, $4)`,
      [id, name, user.id, now],
    );
    await client.query(
      `insert into app.project_members (project_id, user_id, email, role, created_at)
       values ($1, $2, lower($3), 'owner', $4)`,
      [id, user.id, user.email, now],
    );
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
  return {
    id,
    name,
    visibility: "private",
    role: "owner",
    ownerId: user.id,
    memberCount: 1,
    createdAt: now.getTime(),
    updatedAt: now.getTime(),
  };
}

async function requireOwner(pool: PgPool, user: SessionUser, projectId: string): Promise<void> {
  const result = await pool.query<{ owner_id: string }>(
    "select owner_id from app.projects where id = $1 and archived_at is null",
    [projectId],
  );
  if (!result.rows[0]) throw new AppError("NOT_FOUND", "项目不存在", 404);
  if (result.rows[0].owner_id !== user.id) throw new AppError("FORBIDDEN", "只有项目所有者可以操作", 403);
}

export async function getProject(
  pool: PgPool,
  user: SessionUser,
  projectId: string,
): Promise<{ project: ProjectSummary; members: ProjectMember[] }> {
  const projects = await listProjects(pool, user);
  const project = projects.find((item) => item.id === projectId);
  if (!project) throw new AppError("NOT_FOUND", "项目不存在或无权限", 404);

  const result = await pool.query<{
    id: string;
    email: string;
    role: ProjectRole;
    user_id: string | null;
    created_at: Date;
  }>(
    `select id, email, role, user_id, created_at
       from app.project_members
      where project_id = $1
      order by case role when 'owner' then 0 when 'editor' then 1 else 2 end, created_at`,
    [projectId],
  );

  return {
    project,
    members: result.rows.map((row) => ({
      id: row.id,
      email: row.email,
      role: row.role,
      userId: row.user_id,
      createdAt: row.created_at.getTime(),
    })),
  };
}

export async function updateProject(
  pool: PgPool,
  user: SessionUser,
  projectId: string,
  input: { name?: string; visibility?: ProjectVisibility },
): Promise<ProjectSummary> {
  await requireOwner(pool, user, projectId);
  await pool.query(
    `update app.projects
        set name = coalesce($2, name),
            visibility = coalesce($3, visibility),
            updated_at = now()
      where id = $1`,
    [projectId, input.name ?? null, input.visibility ?? null],
  );
  const detail = await getProject(pool, user, projectId);
  return detail.project;
}

export async function inviteMember(
  pool: PgPool,
  user: SessionUser,
  projectId: string,
  email: string,
  role: "editor" | "viewer",
): Promise<ProjectMember> {
  await requireOwner(pool, user, projectId);
  await pool.query(
    "update app.projects set visibility = 'shared', updated_at = now() where id = $1 and visibility = 'private'",
    [projectId],
  );
  const normalized = email.trim().toLowerCase();
  const owner = await pool.query<{ email: string }>(
    `select u.email
       from app.projects p
       join auth."user" u on u.id = p.owner_id
      where p.id = $1`,
    [projectId],
  );
  if (owner.rows[0]?.email.toLowerCase() === normalized) {
    throw new AppError("VALIDATION_ERROR", "项目所有者已经在成员中", 400);
  }
  const existingUser = await pool.query<{ id: string }>(
    'select id from auth."user" where lower(email) = lower($1)',
    [normalized],
  );
  const userId = existingUser.rows[0]?.id ?? null;
  const result = await pool.query<{
    id: string;
    email: string;
    role: ProjectRole;
    user_id: string | null;
    created_at: Date;
  }>(
    `insert into app.project_members (project_id, user_id, email, role, created_at)
     values ($1, $2, $3, $4, now())
     on conflict (project_id, email)
     do update set role = excluded.role, user_id = coalesce(excluded.user_id, app.project_members.user_id)
     returning id, email, role, user_id, created_at`,
    [projectId, userId, normalized, role],
  );
  const row = result.rows[0]!;
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    userId: row.user_id,
    createdAt: row.created_at.getTime(),
  };
}

export async function removeMember(
  pool: PgPool,
  user: SessionUser,
  projectId: string,
  memberId: string,
): Promise<void> {
  await requireOwner(pool, user, projectId);
  const result = await pool.query<{ role: ProjectRole }>(
    "select role from app.project_members where id = $1 and project_id = $2",
    [memberId, projectId],
  );
  if (!result.rows[0]) throw new AppError("NOT_FOUND", "成员不存在", 404);
  if (result.rows[0].role === "owner") throw new AppError("FORBIDDEN", "不能移除项目所有者", 400);
  await pool.query("delete from app.project_members where id = $1 and project_id = $2", [
    memberId,
    projectId,
  ]);
}
