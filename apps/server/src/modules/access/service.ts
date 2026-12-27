import { createHash, randomBytes, randomUUID } from "node:crypto";
import type {
  ProjectDetail,
  ProjectMember,
  ProjectRole,
  ProjectSummary,
  ProjectVisibility,
} from "@pdca/shared";
import type { PgPool } from "../../infra/db.js";
import type { SessionUser } from "../../infra/http.js";
import { AppError, badRequest, forbidden, notFound } from "../../infra/errors.js";

/** Access module. Project membership is the authorization boundary for every business query. */

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export async function listProjects(pool: PgPool, user: SessionUser): Promise<ProjectSummary[]> {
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

export async function createProject(
  pool: PgPool,
  user: SessionUser,
  name: string,
): Promise<ProjectSummary> {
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
  if (!result.rows[0]) throw notFound("项目不存在");
  if (result.rows[0].owner_id !== user.id) {
    throw new AppError("FORBIDDEN", "只有项目所有者可以操作", 403);
  }
}

export async function getProject(
  pool: PgPool,
  user: SessionUser,
  projectId: string,
): Promise<ProjectDetail> {
  const projects = await listProjects(pool, user);
  const project = projects.find((item) => item.id === projectId);
  if (!project) throw notFound("项目不存在或无权限");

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
  return (await getProject(pool, user, projectId)).project;
}

export async function inviteMember(
  pool: PgPool,
  user: SessionUser,
  projectId: string,
  email: string,
  role: "editor" | "viewer",
): Promise<ProjectMember> {
  await requireOwner(pool, user, projectId);
  const normalized = email.trim().toLowerCase();
  const owner = await pool.query<{ email: string }>(
    `select u.email
       from app.projects p
       join auth."user" u on u.id = p.owner_id
      where p.id = $1`,
    [projectId],
  );
  if (owner.rows[0]?.email.toLowerCase() === normalized) {
    throw badRequest("项目所有者已经在成员中");
  }
  await pool.query(
    "update app.projects set visibility = 'shared', updated_at = now() where id = $1 and visibility = 'private'",
    [projectId],
  );

  const existing = await pool.query<{
    id: string;
    user_id: string | null;
    role: ProjectRole;
  }>(
    `select id, user_id, role
       from app.project_members
      where project_id = $1 and lower(email) = $2
      limit 1`,
    [projectId, normalized],
  );
  const current = existing.rows[0];
  if (current?.role === "owner") throw badRequest("不能修改项目所有者的角色");

  // Already joined: this is just a role update and never exposes a new invite token.
  if (current?.user_id) {
    const updated = await pool.query<{
      id: string;
      email: string;
      role: ProjectRole;
      user_id: string | null;
      created_at: Date;
    }>(
      `update app.project_members
          set role = $3
        where id = $1 and project_id = $2
        returning id, email, role, user_id, created_at`,
      [current.id, projectId, role],
    );
    const row = updated.rows[0]!;
    return {
      id: row.id,
      email: row.email,
      role: row.role,
      userId: row.user_id,
      createdAt: row.created_at.getTime(),
    };
  }

  // Members are never bound by email alone. Possession of this one-time token is the proof of
  // invitation; it is stored hashed, expires after seven days and is consumed on acceptance.
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  const result = await pool.query<{
    id: string;
    email: string;
    role: ProjectRole;
    user_id: string | null;
    created_at: Date;
  }>(
    `insert into app.project_members
       (project_id, user_id, email, role, invite_token_hash, invite_expires_at, created_at)
     values ($1, null, $2, $3, $4, $5, now())
     on conflict (project_id, email)
     do update set role = excluded.role,
                   invite_token_hash = excluded.invite_token_hash,
                   invite_expires_at = excluded.invite_expires_at
     returning id, email, role, user_id, created_at`,
    [projectId, normalized, role, tokenHash, expiresAt],
  );
  const row = result.rows[0]!;
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    userId: row.user_id,
    createdAt: row.created_at.getTime(),
    inviteToken: token,
  };
}

/** Consume a one-time invite token for the signed-in user and return the joined project. */
export async function acceptInvite(
  pool: PgPool,
  user: SessionUser,
  token: string,
): Promise<ProjectDetail> {
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const client = await pool.connect();
  let projectId: string;
  try {
    await client.query("begin");
    const invite = (
      await client.query<{ id: string; project_id: string }>(
        `select pm.id, pm.project_id
           from app.project_members pm
           join app.projects p on p.id = pm.project_id
          where pm.invite_token_hash = $1
            and pm.invite_expires_at > now()
            and pm.user_id is null
            and p.visibility = 'shared'
            and p.archived_at is null
          limit 1
          for update of pm`,
        [tokenHash],
      )
    ).rows[0];
    if (!invite) throw notFound("邀请链接无效或已过期");
    const alreadyMember = await client.query(
      "select 1 from app.project_members where project_id = $1 and user_id = $2 and id <> $3 limit 1",
      [invite.project_id, user.id, invite.id],
    );
    if (alreadyMember.rows[0]) throw badRequest("你已经是该项目的成员");
    await client.query(
      `update app.project_members
          set user_id = $1, invite_token_hash = null, invite_expires_at = null
        where id = $2`,
      [user.id, invite.id],
    );
    await client.query("commit");
    projectId = invite.project_id;
  } catch (error) {
    try {
      await client.query("rollback");
    } catch {
      // Keep the original error.
    }
    throw error;
  } finally {
    client.release();
  }
  return getProject(pool, user, projectId);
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
  if (!result.rows[0]) throw notFound("成员不存在");
  if (result.rows[0].role === "owner") throw forbidden("不能移除项目所有者");
  await pool.query("delete from app.project_members where id = $1 and project_id = $2", [
    memberId,
    projectId,
  ]);
}
