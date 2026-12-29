import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { OwnershipTransferInvitation } from "@pdca/shared";
import type { PgPool } from "../../infra/db.js";
import type { SessionUser } from "../../infra/http.js";
import { AppError, badRequest, forbidden, notFound } from "../../infra/errors.js";
import { projectMembers, projects } from "../access/schema.js";
import { user as userTable } from "../identity/schema.js";
import { insertAudit } from "./audit.js";
import { requirePlatformAdmin } from "./service.js";
import { projectOwnershipTransfers } from "./schema.js";

const TRANSFER_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Request an ownership transfer. Ownership changes only after the target account accepts the
 * short-lived token; an administrator cannot complete the transfer alone.
 */
export async function requestProjectTransfer(
  pool: PgPool,
  user: SessionUser,
  projectId: string,
  targetUserId: string,
): Promise<OwnershipTransferInvitation> {
  requirePlatformAdmin(user);
  return pool.transaction(async (db) => {
    const project = (
      await db.select().from(projects).where(eq(projects.id, projectId)).limit(1).for("update")
    )[0];
    if (!project) throw notFound("项目不存在");
    if (project.archivedAt) throw badRequest("归档项目不能转让所有权");
    const target = (
      await db.select().from(userTable).where(eq(userTable.id, targetUserId)).limit(1)
    )[0];
    if (!target) throw badRequest("目标用户不存在");
    if (project.ownerId === target.id) throw badRequest("目标用户已经是项目所有者");

    await db
      .delete(projectOwnershipTransfers)
      .where(
        and(
          eq(projectOwnershipTransfers.projectId, projectId),
          isNull(projectOwnershipTransfers.acceptedAt),
        ),
      );
    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + TRANSFER_TTL_MS);
    const inserted = (
      await db
        .insert(projectOwnershipTransfers)
        .values({
          id: randomUUID(),
          projectId,
          fromOwnerId: project.ownerId,
          toUserId: target.id,
          requestedBy: user.id,
          tokenHash,
          expiresAt,
          acceptedAt: null,
          createdAt: now,
        })
        .returning({ id: projectOwnershipTransfers.id })
    )[0]!;
    await insertAudit(db, user.id, "project.transfer.requested", "project", projectId, {
      to: target.id,
    });
    return {
      id: inserted.id,
      projectId,
      projectName: project.name,
      targetUserId: target.id,
      targetEmail: target.email,
      expiresAt: expiresAt.getTime(),
      token,
    };
  });
}

/** Complete an ownership transfer only for the invited target account. */
export async function acceptProjectTransfer(
  pool: PgPool,
  user: SessionUser,
  token: string,
): Promise<{ projectId: string }> {
  const tokenHash = createHash("sha256").update(token).digest("hex");
  return pool.transaction(async (db) => {
    const candidate = (
      await db
        .select({ projectId: projectOwnershipTransfers.projectId })
        .from(projectOwnershipTransfers)
        .where(eq(projectOwnershipTransfers.tokenHash, tokenHash))
        .limit(1)
    )[0];
    if (!candidate) throw notFound("所有权转移邀请无效或已过期");

    const project = (
      await db
        .select()
        .from(projects)
        .where(eq(projects.id, candidate.projectId))
        .limit(1)
        .for("update")
    )[0];
    if (!project || project.archivedAt) throw notFound("所有权转移邀请无效或已过期");

    const now = new Date();
    const transfer = (
      await db
        .select()
        .from(projectOwnershipTransfers)
        .where(
          and(
            eq(projectOwnershipTransfers.projectId, project.id),
            eq(projectOwnershipTransfers.tokenHash, tokenHash),
            isNull(projectOwnershipTransfers.acceptedAt),
          ),
        )
        .limit(1)
        .for("update")
    )[0];
    if (!transfer || transfer.expiresAt.getTime() <= now.getTime()) {
      throw notFound("所有权转移邀请无效或已过期");
    }
    if (transfer.toUserId !== user.id) {
      throw forbidden("该所有权转移邀请不属于当前账号");
    }
    if (project.ownerId !== transfer.fromOwnerId) {
      throw new AppError("CONFLICT", "项目所有者已发生变化，请管理员重新发起", 409);
    }

    const target = await db
      .select()
      .from(userTable)
      .where(eq(userTable.id, transfer.toUserId))
      .limit(1);
    const oldOwner = await db
      .select()
      .from(userTable)
      .where(eq(userTable.id, transfer.fromOwnerId))
      .limit(1);
    const targetUser = target[0];
    const previousOwner = oldOwner[0];
    if (!targetUser || !previousOwner) throw notFound("转移涉及的用户不存在");

    await db
      .update(projects)
      .set({ ownerId: targetUser.id, visibility: "shared", updatedAt: now })
      .where(eq(projects.id, project.id));

    const oldMembership = (
      await db
        .select()
        .from(projectMembers)
        .where(
          and(
            eq(projectMembers.projectId, project.id),
            eq(projectMembers.userId, previousOwner.id),
          ),
        )
        .limit(1)
        .for("update")
    )[0];
    if (oldMembership) {
      await db
        .update(projectMembers)
        .set({ role: "editor" })
        .where(eq(projectMembers.id, oldMembership.id));
    } else {
      await db.insert(projectMembers).values({
        projectId: project.id,
        userId: previousOwner.id,
        email: previousOwner.email.toLowerCase(),
        role: "editor",
        createdAt: now,
      });
    }

    const targetMembership = (
      await db
        .select()
        .from(projectMembers)
        .where(
          and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, targetUser.id)),
        )
        .limit(1)
        .for("update")
    )[0];
    if (targetMembership) {
      await db
        .update(projectMembers)
        .set({ role: "owner" })
        .where(eq(projectMembers.id, targetMembership.id));
    } else {
      const emailMembership = (
        await db
          .select()
          .from(projectMembers)
          .where(
            and(
              eq(projectMembers.projectId, project.id),
              sql`lower(${projectMembers.email}) = ${targetUser.email.toLowerCase()}`,
            ),
          )
          .limit(1)
          .for("update")
      )[0];
      if (emailMembership?.userId && emailMembership.userId !== targetUser.id) {
        throw new AppError("CONFLICT", "目标邮箱已绑定其他项目成员，请先处理成员关系", 409);
      }
      if (emailMembership) {
        await db
          .update(projectMembers)
          .set({
            userId: targetUser.id,
            role: "owner",
            inviteTokenHash: null,
            inviteExpiresAt: null,
          })
          .where(eq(projectMembers.id, emailMembership.id));
      } else {
        await db.insert(projectMembers).values({
          projectId: project.id,
          userId: targetUser.id,
          email: targetUser.email.toLowerCase(),
          role: "owner",
          createdAt: now,
        });
      }
    }

    await db
      .update(projectOwnershipTransfers)
      .set({ acceptedAt: now })
      .where(eq(projectOwnershipTransfers.id, transfer.id));
    await db
      .delete(projectOwnershipTransfers)
      .where(
        and(
          eq(projectOwnershipTransfers.projectId, project.id),
          isNull(projectOwnershipTransfers.acceptedAt),
        ),
      );
    await insertAudit(db, user.id, "project.transfer.accepted", "project", project.id, {
      from: previousOwner.id,
      to: targetUser.id,
    });
    return { projectId: project.id };
  });
}
