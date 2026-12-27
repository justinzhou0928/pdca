import { and, asc, eq, ilike, inArray, isNull, sql } from "drizzle-orm";
import type {
  Actor,
  CreateWorkItemInput,
  ReorderWorkItemsInput,
  UpdateWorkItemInput,
  WorkItem,
  WorkItemNode,
  WorkItemStatus,
} from "@pdca/shared";
import type { PgDb, ProjectContext } from "../../infra/db.js";
import { actorOf, loadActors } from "../../infra/actors.js";
import { badRequest, invalidTransition, notFound } from "../../infra/errors.js";
import { objectives } from "../objectives/schema.js";
import { writeActivity } from "../timeline/write.js";
import {
  normalizeReminderOffsets,
  replaceRemindersForWorkItem,
} from "../calendar/reminder-service.js";
import { workItems } from "./schema.js";
import { buildWorkItemTree, toWorkItem, type WorkItemRow } from "./dto.js";

export interface ListWorkItemsQuery {
  objectiveId?: number | null;
  status?: WorkItemStatus;
  q?: string;
}

async function ownerMap(db: PgDb, rows: WorkItemRow[]): Promise<Map<string, Actor>> {
  return loadActors(db, rows.map((row) => row.ownerId));
}

async function getWorkItemById(db: PgDb, projectId: string, id: number): Promise<WorkItem> {
  const row = (
    await db
      .select()
      .from(workItems)
      .where(and(eq(workItems.projectId, projectId), eq(workItems.id, id)))
      .limit(1)
  )[0];
  if (!row) throw notFound("任务不存在");
  const actors = await loadActors(db, [row.ownerId]);
  return toWorkItem(row, actorOf(actors, row.ownerId));
}

export async function getWorkItem(db: PgDb, projectId: string, id: number): Promise<WorkItem> {
  return getWorkItemById(db, projectId, id);
}

export async function listWorkItems(
  db: PgDb,
  projectId: string,
  query: ListWorkItemsQuery = {},
): Promise<WorkItem[]> {
  const conditions = [eq(workItems.projectId, projectId)];
  if (query.objectiveId === null) conditions.push(isNull(workItems.objectiveId));
  else if (query.objectiveId !== undefined) conditions.push(eq(workItems.objectiveId, query.objectiveId));
  if (query.status) conditions.push(eq(workItems.status, query.status));
  if (query.q) {
    const escaped = query.q.replace(/[\\%_]/g, "\\$&");
    conditions.push(ilike(workItems.title, `%${escaped}%`));
  }
  const rows = await db
    .select()
    .from(workItems)
    .where(and(...conditions))
    .orderBy(asc(workItems.objectiveId), asc(workItems.parentId), asc(workItems.position), asc(workItems.id));
  const actors = await ownerMap(db, rows);
  return rows.map((row) => toWorkItem(row, actorOf(actors, row.ownerId)));
}

/** Nested task list for one objective. The FK still protects against cross-project references. */
export async function getObjectiveWorkTree(
  db: PgDb,
  projectId: string,
  objectiveId: number,
): Promise<WorkItemNode[]> {
  const objective = (
    await db
      .select({ id: objectives.id })
      .from(objectives)
      .where(and(eq(objectives.projectId, projectId), eq(objectives.id, objectiveId)))
      .limit(1)
  )[0];
  if (!objective) throw notFound("目标不存在");
  const rows = await db
    .select()
    .from(workItems)
    .where(and(eq(workItems.projectId, projectId), eq(workItems.objectiveId, objectiveId)))
    .orderBy(asc(workItems.position), asc(workItems.id));
  const actors = await ownerMap(db, rows);
  return buildWorkItemTree(rows.map((row) => toWorkItem(row, actorOf(actors, row.ownerId))));
}

async function lockObjective(db: PgDb, projectId: string, objectiveId: number) {
  return (
    await db
      .select()
      .from(objectives)
      .where(and(eq(objectives.projectId, projectId), eq(objectives.id, objectiveId)))
      .limit(1)
      .for("update")
  )[0];
}

export interface CreateWorkItemOptions {
  now?: Date;
  originCheckInId?: number | null;
  /** Check-in follow-ups are created immediately after the objective is closed in the same use case. */
  allowClosed?: boolean;
}

export async function createWorkItemForObjective(
  db: PgDb,
  ctx: ProjectContext,
  objectiveId: number,
  input: CreateWorkItemInput,
  options: CreateWorkItemOptions = {},
): Promise<WorkItem> {
  const title = input.title.trim();
  if (!title) throw badRequest("任务标题不能为空");
  if (title.length > 200) throw badRequest("任务标题最多 200 个字符");

  const objective = await lockObjective(db, ctx.projectId, objectiveId);
  if (!objective) throw notFound("目标不存在");
  if (!options.allowClosed && (objective.status === "achieved" || objective.status === "cancelled")) {
    throw invalidTransition("目标已关闭，请先重开后再添加任务");
  }

  let parentId: number | null = null;
  if (input.parentId != null) {
    const parent = (
      await db
        .select()
        .from(workItems)
        .where(and(eq(workItems.projectId, ctx.projectId), eq(workItems.id, input.parentId)))
        .limit(1)
    )[0];
    if (!parent || parent.objectiveId !== objectiveId) {
      throw badRequest("父任务不存在或不属于当前目标");
    }
    parentId = parent.id;
  }

  const siblingsCondition =
    parentId === null
      ? and(
          eq(workItems.projectId, ctx.projectId),
          eq(workItems.objectiveId, objectiveId),
          isNull(workItems.parentId),
        )
      : and(
          eq(workItems.projectId, ctx.projectId),
          eq(workItems.objectiveId, objectiveId),
          eq(workItems.parentId, parentId),
        );
  const maxRow = (
    await db
      .select({ max: sql<number | null>`max(${workItems.position})` })
      .from(workItems)
      .where(siblingsCondition)
  )[0];
  const position = (maxRow?.max ?? 0) + 1;
  const now = options.now ?? new Date();
  const status = input.status ?? "todo";
  const row = (
    await db
      .insert(workItems)
      .values({
        projectId: ctx.projectId,
        objectiveId,
        parentId,
        title,
        description: input.description?.trim() || null,
        status,
        ownerId: input.ownerId ?? ctx.userId,
        dueAt: input.dueAt != null ? new Date(input.dueAt) : null,
        allDay: input.allDay ?? true,
        reminderOffsetsMinutes: normalizeReminderOffsets(input.reminderOffsetsMinutes),
        position,
        originCheckInId: options.originCheckInId ?? null,
        completedAt: status === "done" ? now : null,
        createdBy: ctx.userId,
        updatedBy: ctx.userId,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
  )[0];
  if (!row) throw notFound("任务创建失败");

  await writeActivity(db, {
    projectId: ctx.projectId,
    objectiveId,
    workItemId: row.id,
    actorId: ctx.userId,
    kind: "work_item.created",
    data: { title: row.title, parentId, originCheckInId: options.originCheckInId ?? null },
    now,
  });
  await replaceRemindersForWorkItem(db, ctx.projectId, row, now);
  const actors = await loadActors(db, [row.ownerId]);
  return toWorkItem(row, actorOf(actors, row.ownerId));
}

export async function createStandaloneWorkItem(
  db: PgDb,
  ctx: ProjectContext,
  input: CreateWorkItemInput,
): Promise<WorkItem> {
  const title = input.title.trim();
  if (!title) throw badRequest("任务标题不能为空");
  if (input.parentId != null) throw badRequest("独立任务不能挂在其他任务下");
  const now = new Date();
  const status = input.status ?? "todo";
  const row = (
    await db
      .insert(workItems)
      .values({
        projectId: ctx.projectId,
        objectiveId: null,
        parentId: null,
        title,
        description: input.description?.trim() || null,
        status,
        ownerId: input.ownerId ?? ctx.userId,
        dueAt: input.dueAt != null ? new Date(input.dueAt) : null,
        allDay: input.allDay ?? true,
        reminderOffsetsMinutes: normalizeReminderOffsets(input.reminderOffsetsMinutes),
        position: 1,
        completedAt: status === "done" ? now : null,
        createdBy: ctx.userId,
        updatedBy: ctx.userId,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
  )[0];
  if (!row) throw notFound("任务创建失败");
  await writeActivity(db, {
    projectId: ctx.projectId,
    actorId: ctx.userId,
    kind: "work_item.created",
    data: { title: row.title, objectiveId: null },
    now,
  });
  await replaceRemindersForWorkItem(db, ctx.projectId, row, now);
  const actors = await loadActors(db, [row.ownerId]);
  return toWorkItem(row, actorOf(actors, row.ownerId));
}

export async function updateWorkItem(
  db: PgDb,
  ctx: ProjectContext,
  workItemId: number,
  input: UpdateWorkItemInput,
): Promise<WorkItem> {
  const current = (
    await db
      .select()
      .from(workItems)
      .where(and(eq(workItems.projectId, ctx.projectId), eq(workItems.id, workItemId)))
      .limit(1)
      .for("update")
  )[0];
  if (!current) throw notFound("任务不存在");
  if (current.objectiveId !== null) {
    const objective = (
      await db
        .select()
        .from(objectives)
        .where(and(eq(objectives.projectId, ctx.projectId), eq(objectives.id, current.objectiveId)))
        .limit(1)
    )[0];
    if (objective && (objective.status === "achieved" || objective.status === "cancelled")) {
      throw invalidTransition("目标已关闭，请先重开后再修改任务");
    }
  }

  const now = new Date();
  const patch: Partial<typeof workItems.$inferInsert> = { updatedAt: now, updatedBy: ctx.userId };
  if (input.title !== undefined) {
    const title = input.title.trim();
    if (!title) throw badRequest("任务标题不能为空");
    patch.title = title;
  }
  if (input.description !== undefined) patch.description = input.description?.trim() || null;
  if (input.ownerId !== undefined) patch.ownerId = input.ownerId;
  if (input.dueAt !== undefined) patch.dueAt = input.dueAt === null ? null : new Date(input.dueAt);
  if (input.allDay !== undefined) patch.allDay = input.allDay;
  if (input.reminderOffsetsMinutes !== undefined) {
    patch.reminderOffsetsMinutes = normalizeReminderOffsets(input.reminderOffsetsMinutes);
  }
  if (input.status !== undefined) {
    patch.status = input.status;
    if (input.status === "done" && current.status !== "done") patch.completedAt = now;
    if (input.status !== "done") patch.completedAt = null;
  }
  const updated = (
    await db
      .update(workItems)
      .set(patch)
      .where(and(eq(workItems.projectId, ctx.projectId), eq(workItems.id, workItemId)))
      .returning()
  )[0];
  if (!updated) throw notFound("任务不存在");

  if (input.status !== undefined && input.status !== current.status) {
    await writeActivity(db, {
      projectId: ctx.projectId,
      objectiveId: updated.objectiveId,
      workItemId: updated.id,
      actorId: ctx.userId,
      kind: "work_item.status_changed",
      data: { title: updated.title, from: current.status, to: updated.status },
      now,
    });
  } else if (Object.keys(input).some((key) => key !== "status")) {
    await writeActivity(db, {
      projectId: ctx.projectId,
      objectiveId: updated.objectiveId,
      workItemId: updated.id,
      actorId: ctx.userId,
      kind: "work_item.updated",
      data: { title: updated.title, fields: Object.keys(input) },
      now,
    });
  }
  if (
    input.status !== undefined ||
    input.dueAt !== undefined ||
    input.ownerId !== undefined ||
    input.reminderOffsetsMinutes !== undefined ||
    input.allDay !== undefined
  ) {
    await replaceRemindersForWorkItem(db, ctx.projectId, updated, now);
  }
  return getWorkItemById(db, ctx.projectId, updated.id);
}

/** Full-sibling coverage reorder; partial/foreign lists are rejected. */
export async function reorderWorkItems(
  db: PgDb,
  ctx: ProjectContext,
  input: ReorderWorkItemsInput,
): Promise<void> {
  if (input.orderedIds.length === 0) throw badRequest("重排列表不能为空");
  if (new Set(input.orderedIds).size !== input.orderedIds.length) {
    throw badRequest("重排列表不能包含重复任务");
  }
  if (input.objectiveId !== null) {
    const objective = await lockObjective(db, ctx.projectId, input.objectiveId);
    if (!objective) throw notFound("目标不存在");
    if (objective.status === "achieved" || objective.status === "cancelled") {
      throw invalidTransition("目标已关闭，请先重开后再调整任务");
    }
  }

  const objectiveCondition =
    input.objectiveId === null ? isNull(workItems.objectiveId) : eq(workItems.objectiveId, input.objectiveId);
  const parentCondition = input.parentId === null ? isNull(workItems.parentId) : eq(workItems.parentId, input.parentId);
  const siblings = await db
    .select({ id: workItems.id })
    .from(workItems)
    .where(and(eq(workItems.projectId, ctx.projectId), objectiveCondition, parentCondition));
  const siblingIds = new Set(siblings.map((row) => row.id));
  if (
    siblings.length !== input.orderedIds.length ||
    input.orderedIds.some((id) => !siblingIds.has(id))
  ) {
    throw badRequest("重排必须覆盖这一层的全部任务");
  }

  const now = new Date();
  for (const [index, id] of input.orderedIds.entries()) {
    await db
      .update(workItems)
      .set({ position: index + 1, updatedAt: now, updatedBy: ctx.userId })
      .where(and(eq(workItems.projectId, ctx.projectId), inArray(workItems.id, [id])));
  }
  await writeActivity(db, {
    projectId: ctx.projectId,
    objectiveId: input.objectiveId,
    actorId: ctx.userId,
    kind: "work_item.reordered",
    data: { objectiveId: input.objectiveId, parentId: input.parentId, count: input.orderedIds.length },
    now,
  });
}
