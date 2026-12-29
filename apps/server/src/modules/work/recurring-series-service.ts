import { and, eq, gte, inArray } from "drizzle-orm";
import type {
  RecurringSeriesDetail,
  RecurringSeriesMutation,
  UpdateRecurringSeriesInput,
} from "@pdca/shared";
import type { PgDb, ProjectContext } from "../../infra/db.js";
import { badRequest, invalidTransition, notFound } from "../../infra/errors.js";
import {
  normalizeReminderOffsets,
  reconcileRemindersForWorkItem,
} from "../calendar/reminder-service.js";
import { reminders } from "../calendar/schema.js";
import { recurringTaskSeries } from "../calendar/schema.js";
import { writeActivity } from "../timeline/write.js";
import { workItems } from "./schema.js";
import { lockObjective } from "./service.js";

type SeriesRow = typeof recurringTaskSeries.$inferSelect;

function toDetail(row: SeriesRow): RecurringSeriesDetail {
  return {
    id: row.id,
    objectiveId: row.objectiveId,
    title: row.title,
    description: row.description,
    ownerId: row.ownerId,
    dueAt: row.dtstart.getTime(),
    allDay: row.allDay,
    reminderOffsetsMinutes: row.reminderOffsetsMinutes,
    timezone: row.timezone,
    active: row.active,
  };
}

/** Lock in objective -> series order, matching objective close and materialization. */
async function lockSeries(db: PgDb, ctx: ProjectContext, seriesId: string): Promise<SeriesRow> {
  const initial = (
    await db
      .select()
      .from(recurringTaskSeries)
      .where(
        and(eq(recurringTaskSeries.projectId, ctx.projectId), eq(recurringTaskSeries.id, seriesId)),
      )
      .limit(1)
  )[0];
  if (!initial) throw notFound("Recurring series not found");
  if (initial.objectiveId !== null) {
    const objective = await lockObjective(db, ctx.projectId, initial.objectiveId);
    if (!objective) throw notFound("Objective not found");
    if (objective.status === "achieved" || objective.status === "cancelled") {
      throw invalidTransition("Objective is closed. Reopen it before changing recurring tasks.");
    }
  }
  const current = (
    await db
      .select()
      .from(recurringTaskSeries)
      .where(
        and(eq(recurringTaskSeries.projectId, ctx.projectId), eq(recurringTaskSeries.id, seriesId)),
      )
      .limit(1)
      .for("update")
  )[0];
  if (!current) throw notFound("Recurring series not found");
  if (current.objectiveId !== initial.objectiveId) {
    throw invalidTransition("Task ownership changed. Refresh and try again.");
  }
  return current;
}

export async function getRecurringSeries(
  db: PgDb,
  ctx: ProjectContext,
  seriesId: string,
): Promise<RecurringSeriesDetail> {
  const row = (
    await db
      .select()
      .from(recurringTaskSeries)
      .where(
        and(eq(recurringTaskSeries.projectId, ctx.projectId), eq(recurringTaskSeries.id, seriesId)),
      )
      .limit(1)
  )[0];
  if (!row) throw notFound("Recurring series not found");
  return toDetail(row);
}

/** Apply content, owner, and reminder changes to future unfinished occurrences. */
export async function updateRecurringSeries(
  db: PgDb,
  ctx: ProjectContext,
  seriesId: string,
  input: UpdateRecurringSeriesInput,
): Promise<RecurringSeriesMutation> {
  const series = await lockSeries(db, ctx, seriesId);
  if (!series.active) throw invalidTransition("This recurring series has been stopped.");
  const now = new Date();
  const seriesPatch: Partial<typeof recurringTaskSeries.$inferInsert> = {
    updatedAt: now,
  };
  const itemPatch: Partial<typeof workItems.$inferInsert> = {
    updatedAt: now,
    updatedBy: ctx.userId,
  };
  if (input.title !== undefined) {
    const title = input.title.trim();
    if (!title) throw badRequest("Task title cannot be empty");
    seriesPatch.title = title;
    itemPatch.title = title;
  }
  if (input.description !== undefined) {
    const description = input.description?.trim() || null;
    seriesPatch.description = description;
    itemPatch.description = description;
  }
  if (input.ownerId !== undefined) {
    seriesPatch.ownerId = input.ownerId;
    itemPatch.ownerId = input.ownerId;
  }
  if (input.reminderOffsetsMinutes !== undefined) {
    const offsets = normalizeReminderOffsets(input.reminderOffsetsMinutes);
    seriesPatch.reminderOffsetsMinutes = offsets;
    itemPatch.reminderOffsetsMinutes = offsets;
  }

  const futureRows = await db
    .select()
    .from(workItems)
    .where(
      and(
        eq(workItems.projectId, ctx.projectId),
        eq(workItems.recurrenceSeriesId, series.id),
        gte(workItems.occurrenceAt, now),
        inArray(workItems.status, ["todo", "doing"]),
      ),
    )
    .orderBy(workItems.occurrenceAt)
    .for("update");
  await db
    .update(recurringTaskSeries)
    .set(seriesPatch)
    .where(eq(recurringTaskSeries.id, series.id));
  for (const row of futureRows) {
    const updated = (
      await db
        .update(workItems)
        .set(itemPatch)
        .where(and(eq(workItems.projectId, ctx.projectId), eq(workItems.id, row.id)))
        .returning()
    )[0];
    if (updated) await reconcileRemindersForWorkItem(db, ctx.projectId, updated, now);
  }
  await writeActivity(db, {
    projectId: ctx.projectId,
    objectiveId: series.objectiveId,
    actorId: ctx.userId,
    kind: "work_item.updated",
    data: {
      title: seriesPatch.title ?? series.title,
      seriesId: series.id,
      futureOnly: true,
      count: futureRows.length,
    },
    now,
  });
  return { updatedCount: futureRows.length };
}

/** Stop future generation and cancel every unfinished occurrence of the series. */
export async function stopRecurringSeries(
  db: PgDb,
  ctx: ProjectContext,
  seriesId: string,
): Promise<RecurringSeriesMutation> {
  const series = await lockSeries(db, ctx, seriesId);
  if (!series.active) return { cancelledCount: 0, active: false };
  const now = new Date();
  const rows = await db
    .select()
    .from(workItems)
    .where(
      and(
        eq(workItems.projectId, ctx.projectId),
        eq(workItems.recurrenceSeriesId, series.id),
        inArray(workItems.status, ["todo", "doing"]),
      ),
    )
    .orderBy(workItems.occurrenceAt)
    .for("update");
  await db
    .update(recurringTaskSeries)
    .set({ active: false, updatedAt: now })
    .where(eq(recurringTaskSeries.id, series.id));
  const ids = rows.map((row) => row.id);
  if (ids.length > 0) {
    await db
      .update(workItems)
      .set({ status: "cancelled", completedAt: null, updatedAt: now, updatedBy: ctx.userId })
      .where(and(eq(workItems.projectId, ctx.projectId), inArray(workItems.id, ids)));
    await db
      .delete(reminders)
      .where(and(eq(reminders.projectId, ctx.projectId), inArray(reminders.workItemId, ids)));
    for (const row of rows) {
      await writeActivity(db, {
        projectId: ctx.projectId,
        objectiveId: row.objectiveId,
        workItemId: row.id,
        actorId: ctx.userId,
        kind: "work_item.status_changed",
        data: { title: row.title, from: row.status, to: "cancelled", reason: "series_stopped" },
        now,
      });
    }
  }
  return { cancelledCount: rows.length, active: false };
}
