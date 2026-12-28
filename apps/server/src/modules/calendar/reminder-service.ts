import { and, asc, eq, inArray, lte } from "drizzle-orm";
import type { ReminderItem, ReminderListResponse, WorkItemStatus } from "@pdca/shared";
import type { PgDb } from "../../infra/db.js";
import { badRequest, notFound } from "../../infra/errors.js";
import { workItems } from "../work/schema.js";
import { reminders } from "./schema.js";

const MAX_OFFSET_MINUTES = 43_200;

/** Validate and deduplicate reminder offsets (minutes before the due time). */
export function normalizeReminderOffsets(input: number[] | null | undefined): number[] {
  if (!input) return [];
  const valid = input.every(
    (value) => Number.isInteger(value) && value >= 0 && value <= MAX_OFFSET_MINUTES,
  );
  if (!valid) throw badRequest("提醒提前量必须是 0 到 43200 之间的整数分钟");
  return [...new Set(input)].sort((a, b) => a - b);
}

interface ReminderSource {
  id: number;
  ownerId: string | null;
  createdBy: string | null;
  dueAt: Date | null;
  status: WorkItemStatus;
  reminderOffsetsMinutes: number[];
}

/**
 * Reconcile reminders in place. Unchanged rows keep their ID and read/snooze state; only
 * changes to the effective recipient, offset or computed reminder time update a row.
 */
export async function reconcileRemindersForWorkItem(
  db: PgDb,
  projectId: string,
  item: ReminderSource,
  now: Date = new Date(),
): Promise<void> {
  const existing = await db
    .select()
    .from(reminders)
    .where(and(eq(reminders.projectId, projectId), eq(reminders.workItemId, item.id)));
  const inactive = item.status === "done" || item.status === "cancelled" || !item.dueAt;
  const userId = item.ownerId ?? item.createdBy;
  const offsets = inactive || !userId ? [] : normalizeReminderOffsets(item.reminderOffsetsMinutes);
  const desired = new Map(
    offsets.map((offsetMinutes) => [
      offsetMinutes,
      new Date(item.dueAt!.getTime() - offsetMinutes * 60_000),
    ]),
  );
  const desiredUser = userId ?? "";

  const staleIds = existing
    .filter((row) => row.userId !== desiredUser || !desired.has(row.offsetMinutes))
    .map((row) => row.id);
  if (staleIds.length > 0) {
    await db
      .delete(reminders)
      .where(and(eq(reminders.projectId, projectId), inArray(reminders.id, staleIds)));
  }

  for (const [offsetMinutes, remindAt] of desired) {
    const current = existing.find(
      (row) => row.userId === desiredUser && row.offsetMinutes === offsetMinutes,
    );
    if (!current) {
      await db
        .insert(reminders)
        .values({
          projectId,
          workItemId: item.id,
          userId: desiredUser,
          offsetMinutes,
          remindAt,
          status: "pending",
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing();
      continue;
    }
    if (current.remindAt.getTime() !== remindAt.getTime()) {
      await db
        .update(reminders)
        .set({ remindAt, status: "pending", updatedAt: now })
        .where(eq(reminders.id, current.id));
    }
  }
}

function toReminderItem(row: {
  id: number;
  workItemId: number;
  remindAt: Date;
  offsetMinutes: number;
  status: "pending" | "read";
  title: string;
  dueAt: Date | null;
  objectiveId: number | null;
  taskStatus: WorkItemStatus;
  allDay: boolean;
}): ReminderItem {
  return {
    id: row.id,
    workItemId: row.workItemId,
    title: row.title,
    dueAt: row.dueAt?.getTime() ?? null,
    remindAt: row.remindAt.getTime(),
    offsetMinutes: row.offsetMinutes,
    status: row.status,
    objectiveId: row.objectiveId,
    taskStatus: row.taskStatus,
    allDay: row.allDay,
  };
}

/** Reminders that are due now for the signed-in user (in-app only). */
export async function listDueReminders(
  db: PgDb,
  projectId: string,
  userId: string,
  now: Date = new Date(),
): Promise<ReminderListResponse> {
  const rows = await db
    .select({
      id: reminders.id,
      workItemId: reminders.workItemId,
      remindAt: reminders.remindAt,
      offsetMinutes: reminders.offsetMinutes,
      status: reminders.status,
      title: workItems.title,
      dueAt: workItems.dueAt,
      objectiveId: workItems.objectiveId,
      taskStatus: workItems.status,
      allDay: workItems.allDay,
    })
    .from(reminders)
    .innerJoin(
      workItems,
      and(eq(workItems.id, reminders.workItemId), eq(workItems.projectId, projectId)),
    )
    .where(
      and(
        eq(reminders.projectId, projectId),
        eq(reminders.userId, userId),
        eq(reminders.status, "pending"),
        lte(reminders.remindAt, now),
        inArray(workItems.status, ["todo", "doing"]),
      ),
    )
    .orderBy(asc(reminders.remindAt))
    .limit(500);
  const items = rows.map(toReminderItem);
  return { items, dueCount: items.length };
}

export async function markReminderRead(
  db: PgDb,
  projectId: string,
  userId: string,
  reminderId: number,
  now: Date = new Date(),
): Promise<void> {
  const updated = await db
    .update(reminders)
    .set({ status: "read", updatedAt: now })
    .where(
      and(
        eq(reminders.id, reminderId),
        eq(reminders.projectId, projectId),
        eq(reminders.userId, userId),
      ),
    )
    .returning({ id: reminders.id });
  if (!updated[0]) throw notFound("提醒不存在");
}

export async function snoozeReminder(
  db: PgDb,
  projectId: string,
  userId: string,
  reminderId: number,
  minutes: number,
  now: Date = new Date(),
): Promise<{ id: number; remindAt: number }> {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 10_080) {
    throw badRequest("稍后提醒时间必须是 1 到 10080 分钟");
  }
  const remindAt = new Date(now.getTime() + minutes * 60_000);
  const updated = await db
    .update(reminders)
    .set({ remindAt, status: "pending", updatedAt: now })
    .where(
      and(
        eq(reminders.id, reminderId),
        eq(reminders.projectId, projectId),
        eq(reminders.userId, userId),
      ),
    )
    .returning({ id: reminders.id });
  const row = updated[0];
  if (!row) throw notFound("提醒不存在");
  return { id: row.id, remindAt: remindAt.getTime() };
}

export async function markAllRemindersRead(
  db: PgDb,
  projectId: string,
  userId: string,
  now: Date = new Date(),
): Promise<void> {
  await db
    .update(reminders)
    .set({ status: "read", updatedAt: now })
    .where(
      and(
        eq(reminders.projectId, projectId),
        eq(reminders.userId, userId),
        eq(reminders.status, "pending"),
        lte(reminders.remindAt, now),
      ),
    );
}
