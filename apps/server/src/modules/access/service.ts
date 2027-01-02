import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt, isNull, ne, sql } from "drizzle-orm";
import type {
  ProjectDetail,
  ProjectMember,
  ProjectRole,
  ProjectSummary,
  ProjectVisibility,
} from "@pdca/shared";
import type { PgDb, PgPool } from "../../infra/db.js";
import type { SessionUser } from "../../infra/http.js";
import { AppError, badRequest, forbidden, notFound } from "../../infra/errors.js";
import { user as userTable } from "../identity/schema.js";
import { projectMembers, projects } from "./schema.js";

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
    role: row.owner_id === user.id ? "owner" : (row.role ?? "viewer"),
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
  await pool.transaction(async (db) => {
    await db.insert(projects).values({
      id,
      name,
      ownerId: user.id,
      visibility: "private",
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(projectMembers).values({
      projectId: id,
      userId: user.id,
      email: user.email.toLowerCase(),
      role: "owner",
      createdAt: now,
    });
  });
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

export async function getProject(
  pool: PgPool,
  user: SessionUser,
  projectId: string,
): Promise<ProjectDetail> {
  const projectsForUser = await listProjects(pool, user);
  const project = projectsForUser.find((item) => item.id === projectId);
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

async function lockOwnedProject(
  db: PgDb,
  userId: string,
  projectId: string,
): Promise<typeof projects.$inferSelect> {
  const row = (
    await db.select().from(projects).where(eq(projects.id, projectId)).limit(1).for("update")
  )[0];
  if (!row || row.archivedAt) throw notFound("项目不存在");
  if (row.ownerId !== userId) {
    throw new AppError("FORBIDDEN", "只有项目所有者可以操作", 403);
  }
  return row;
}

export async function updateProject(
  pool: PgPool,
  user: SessionUser,
  projectId: string,
  input: { name?: string; visibility?: ProjectVisibility },
): Promise<ProjectSummary> {
  await pool.transaction(async (db) => {
    await lockOwnedProject(db, user.id, projectId);
    await db
      .update(projects)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
        updatedAt: new Date(),
      })
      .where(eq(projects.id, projectId));
  });
  return (await getProject(pool, user, projectId)).project;
}

export async function inviteMember(
  pool: PgPool,
  user: SessionUser,
  projectId: string,
  email: string,
  role: "editor" | "viewer",
): Promise<ProjectMember> {
  const normalized = email.trim().toLowerCase();
  return pool.transaction(async (db) => {
    const project = await lockOwnedProject(db, user.id, projectId);

    const owner = (
      await db
        .select({ email: userTable.email })
        .from(userTable)
        .where(eq(userTable.id, project.ownerId))
        .limit(1)
    )[0];
    if (owner?.email.toLowerCase() === normalized) {
      throw badRequest("项目所有者已经在成员中");
    }
    if (project.visibility === "private") {
      await db
        .update(projects)
        .set({ visibility: "shared", updatedAt: new Date() })
        .where(eq(projects.id, projectId));
    }

    const current = (
      await db
        .select()
        .from(projectMembers)
        .where(
          and(
            eq(projectMembers.projectId, projectId),
            sql`lower(${projectMembers.email}) = ${normalized}`,
          ),
        )
        .limit(1)
        .for("update")
    )[0];
    if (current?.role === "owner") throw badRequest("不能修改项目所有者的角色");

    // Already joined: this is just a role update and never exposes a new invite token.
    if (current?.userId) {
      const updated = (
        await db
          .update(projectMembers)
          .set({ role })
          .where(and(eq(projectMembers.id, current.id), eq(projectMembers.projectId, projectId)))
          .returning()
      )[0]!;
      return toMember(updated);
    }

    // Possession of this one-time token is the proof of invitation; it is stored hashed,
    // expires after seven days and is consumed on acceptance.
    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
    const row = (
      await db
        .insert(projectMembers)
        .values({
          projectId,
          userId: null,
          email: normalized,
          role,
          inviteTokenHash: tokenHash,
          inviteExpiresAt: expiresAt,
          createdAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [projectMembers.projectId, projectMembers.email],
          set: {
            role,
            userId: null,
            inviteTokenHash: tokenHash,
            inviteExpiresAt: expiresAt,
          },
        })
        .returning()
    )[0]!;
    return { ...toMember(row), inviteToken: token };
  });
}

/** Consume a one-time invite token for the signed-in user and return the joined project. */
export async function acceptInvite(
  pool: PgPool,
  user: SessionUser,
  token: string,
): Promise<ProjectDetail> {
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const projectId = await pool.transaction(async (db) => {
    const candidate = (
      await db
        .select({ projectId: projectMembers.projectId })
        .from(projectMembers)
        .where(eq(projectMembers.inviteTokenHash, tokenHash))
        .limit(1)
    )[0];
    if (!candidate) throw notFound("邀请链接无效或已过期");

    const project = (
      await db
        .select({ visibility: projects.visibility, archivedAt: projects.archivedAt })
        .from(projects)
        .where(eq(projects.id, candidate.projectId))
        .limit(1)
        .for("update")
    )[0];
    if (!project) throw notFound("邀请链接无效或已过期");
    if (project.visibility !== "shared" || project.archivedAt) {
      throw notFound("邀请链接无效或已过期");
    }

    const invite = (
      await db
        .select()
        .from(projectMembers)
        .where(
          and(
            eq(projectMembers.projectId, candidate.projectId),
            eq(projectMembers.inviteTokenHash, tokenHash),
            isNull(projectMembers.userId),
            gt(projectMembers.inviteExpiresAt, new Date()),
          ),
        )
        .limit(1)
        .for("update")
    )[0];
    if (!invite) throw notFound("邀请链接无效或已过期");

    const alreadyMember = (
      await db
        .select({ id: projectMembers.id })
        .from(projectMembers)
        .where(
          and(
            eq(projectMembers.projectId, invite.projectId),
            eq(projectMembers.userId, user.id),
            ne(projectMembers.id, invite.id),
          ),
        )
        .limit(1)
    )[0];
    if (alreadyMember) throw badRequest("你已经是该项目的成员");

    await db
      .update(projectMembers)
      .set({ userId: user.id, inviteTokenHash: null, inviteExpiresAt: null })
      .where(eq(projectMembers.id, invite.id));
    return invite.projectId;
  });
  return getProject(pool, user, projectId);
}

/**
 * Whether `email` has an unexpired, unconsumed invitation on a shared, live project.
 * Lets self-registration stay closed while invited people can still create their account.
 */
export async function hasPendingInviteForEmail(pool: PgPool, email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  const result = await pool.query<{ invited: number }>(
    `select 1 as invited
       from app.project_members pm
       join app.projects p on p.id = pm.project_id
      where pm.user_id is null
        and lower(pm.email) = $1
        and pm.invite_token_hash is not null
        and pm.invite_expires_at > now()
        and p.visibility = 'shared'
        and p.archived_at is null
      limit 1`,
    [normalized],
  );
  return result.rows.length > 0;
}

export async function removeMember(
  pool: PgPool,
  user: SessionUser,
  projectId: string,
  memberId: string,
): Promise<void> {
  await pool.transaction(async (db) => {
    await lockOwnedProject(db, user.id, projectId);
    const member = (
      await db
        .select({ role: projectMembers.role })
        .from(projectMembers)
        .where(and(eq(projectMembers.id, memberId), eq(projectMembers.projectId, projectId)))
        .limit(1)
        .for("update")
    )[0];
    if (!member) throw notFound("成员不存在");
    if (member.role === "owner") throw forbidden("不能移除项目所有者");
    await db
      .delete(projectMembers)
      .where(and(eq(projectMembers.id, memberId), eq(projectMembers.projectId, projectId)));
  });
}

function toMember(row: typeof projectMembers.$inferSelect): ProjectMember {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    userId: row.userId,
    createdAt: row.createdAt.getTime(),
  };
}
