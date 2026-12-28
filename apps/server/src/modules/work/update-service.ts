import { and, eq } from "drizzle-orm";
import type { UpdateWorkItemInput, WorkItem } from "@pdca/shared";
import type { PgDb, ProjectContext } from "../../infra/db.js";
import { badRequest, invalidTransition, notFound } from "../../infra/errors.js";
import {
  normalizeReminderOffsets,
  reconcileRemindersForWorkItem,
} from "../calendar/reminder-service.js";
import { writeActivity } from "../timeline/write.js";
import { workItems } from "./schema.js";
import { getWorkItem, lockObjective } from "./service.js";

/** Update one task under the target-before-task lock protocol with complete activity logs. */
export async function updateWorkItem(
  db: PgDb,
  ctx: ProjectContext,
  workItemId: number,
  input: UpdateWorkItemInput,
): Promise<WorkItem> {
  const initial = (
    await db
      .select()
      .from(workItems)
      .where(and(eq(workItems.projectId, ctx.projectId), eq(workItems.id, workItemId)))
      .limit(1)
  )[0];
  if (!initial) throw notFound("任务不存在");
  if (initial.objectiveId !== null) {
    const objective = await lockObjective(db, ctx.projectId, initial.objectiveId);
    if (objective && (objective.status === "achieved" || objective.status === "cancelled")) {
      throw invalidTransition("目标已关闭，请先重开后再修改任务");
    }
  }
  const current = (
    await db
      .select()
      .from(workItems)
      .where(and(eq(workItems.projectId, ctx.projectId), eq(workItems.id, workItemId)))
      .limit(1)
      .for("update")
  )[0];
  if (!current) throw notFound("任务不存在");
  if (current.objectiveId !== initial.objectiveId) {
    throw invalidTransition("任务归属已变化，请刷新后重试");
  }

  const now = new Date();
  const patch: Partial<typeof workItems.$inferInsert> = { updatedAt: now, updatedBy: ctx.userId };
  const changedFields: string[] = [];
  if (input.title !== undefined) {
    const title = input.title.trim();
    if (!title) throw badRequest("任务标题不能为空");
    patch.title = title;
    if (title !== current.title) changedFields.push("title");
  }
  if (input.description !== undefined) {
    patch.description = input.description?.trim() || null;
    if (patch.description !== current.description) changedFields.push("description");
  }
  if (input.ownerId !== undefined) {
    patch.ownerId = input.ownerId;
    if (input.ownerId !== current.ownerId) changedFields.push("ownerId");
  }
  if (input.dueAt !== undefined) {
    patch.dueAt = input.dueAt === null ? null : new Date(input.dueAt);
    if ((patch.dueAt?.getTime() ?? null) !== (current.dueAt?.getTime() ?? null)) {
      changedFields.push("dueAt");
    }
  }
  if (input.allDay !== undefined) {
    patch.allDay = input.allDay;
    if (input.allDay !== current.allDay) changedFields.push("allDay");
  }
  if (input.reminderOffsetsMinutes !== undefined) {
    patch.reminderOffsetsMinutes = normalizeReminderOffsets(input.reminderOffsetsMinutes);
    if (
      JSON.stringify([...patch.reminderOffsetsMinutes].sort((a, b) => a - b)) !==
      JSON.stringify([...current.reminderOffsetsMinutes].sort((a, b) => a - b))
    ) {
      changedFields.push("reminderOffsetsMinutes");
    }
  }
  if (input.status !== undefined) {
    patch.status = input.status;
    if (input.status === "done" && current.status !== "done") patch.completedAt = now;
    if (input.status !== "done") patch.completedAt = null;
    if (input.status !== current.status) changedFields.push("status");
  }
  const updated = (
    await db
      .update(workItems)
      .set(patch)
      .where(and(eq(workItems.projectId, ctx.projectId), eq(workItems.id, workItemId)))
      .returning()
  )[0];
  if (!updated) throw notFound("任务不存在");

  const statusChanged = changedFields.includes("status");
  const nonStatusFields = changedFields.filter((field) => field !== "status");
  if (statusChanged) {
    await writeActivity(db, {
      projectId: ctx.projectId,
      objectiveId: updated.objectiveId,
      workItemId: updated.id,
      actorId: ctx.userId,
      kind: "work_item.status_changed",
      data: { title: updated.title, from: current.status, to: updated.status },
      now,
    });
  }
  if (nonStatusFields.length > 0) {
    await writeActivity(db, {
      projectId: ctx.projectId,
      objectiveId: updated.objectiveId,
      workItemId: updated.id,
      actorId: ctx.userId,
      kind: "work_item.updated",
      data: { title: updated.title, fields: nonStatusFields },
      now,
    });
  }
  const nowInactive = updated.status === "done" || updated.status === "cancelled";
  const wasInactive = current.status === "done" || current.status === "cancelled";
  const reminderScopeChanged = changedFields.some((field) =>
    ["dueAt", "ownerId", "reminderOffsetsMinutes"].includes(field),
  );
  if (nowInactive || wasInactive || reminderScopeChanged) {
    await reconcileRemindersForWorkItem(db, ctx.projectId, updated, now);
  }
  return getWorkItem(db, ctx.projectId, updated.id);
}
