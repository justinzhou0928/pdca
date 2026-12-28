import { and, asc, eq } from "drizzle-orm";
import rrulePkg from "rrule";
import type { Options as RRuleOptions } from "rrule";
import {
  DAY_MS,
  type CreateWorkItemInput,
  type RecurrenceFrequency,
  type RecurrenceInput,
  type WeekdayCode,
  type WorkItem,
} from "@pdca/shared";
import type { PgDb, ProjectContext } from "../../infra/db.js";
import { actorOf, loadActors } from "../../infra/actors.js";
import { badRequest, notFound } from "../../infra/errors.js";
import { objectives } from "../objectives/schema.js";
import { writeActivity } from "../timeline/write.js";
import { toWorkItem, type WorkItemRow } from "../work/dto.js";
import { workItems } from "../work/schema.js";
import { normalizeReminderOffsets, replaceRemindersForWorkItem } from "./reminder-service.js";
import { recurringTaskSeries } from "./schema.js";

const SERIES_HORIZON_DAYS = 90;

// rrule ships a CommonJS build; Node ESM cannot decode its named exports.
const { RRule } = rrulePkg as unknown as typeof import("rrule");
type RRuleInstance = InstanceType<typeof RRule>;

const WEEKDAYS: Record<WeekdayCode, number> = {
  MO: 0,
  TU: 1,
  WE: 2,
  TH: 3,
  FR: 4,
  SA: 5,
  SU: 6,
};

const FREQUENCIES: Record<RecurrenceFrequency, RRuleOptions["freq"]> = {
  DAILY: RRule.DAILY,
  WEEKLY: RRule.WEEKLY,
  MONTHLY: RRule.MONTHLY,
  YEARLY: RRule.YEARLY,
};

type SeriesRow = typeof recurringTaskSeries.$inferSelect;

/** Build the stored RRULE line (without DTSTART) from the structured UI input. */
export function buildRRuleText(input: RecurrenceInput, dtstart: Date): string {
  const options: Partial<RRuleOptions> = {
    freq: FREQUENCIES[input.freq],
    dtstart,
    interval: input.interval ?? 1,
  };
  if (input.freq === "WEEKLY" && input.weekdays?.length) {
    options.byweekday = input.weekdays.map((day) => WEEKDAYS[day]);
  }
  if (input.freq === "MONTHLY" && input.monthDay != null) {
    options.bymonthday = input.monthDay;
  }
  if (input.count != null) options.count = input.count;
  if (input.until != null) options.until = new Date(input.until);
  const rule = new RRule(options as RRuleOptions);
  const line = rule
    .toString()
    .split("\n")
    .find((item) => item.startsWith("RRULE:"));
  if (!line) throw badRequest("无法生成重复规则");
  return line.replace(/^RRULE:/, "");
}

function ruleOf(series: SeriesRow): RRuleInstance {
  let parsed: Partial<RRuleOptions>;
  try {
    parsed = RRule.parseString(series.rrule);
  } catch {
    throw badRequest("任务的重复规则无效");
  }
  return new RRule({
    ...parsed,
    dtstart: series.dtstart,
    tzid: series.timezone,
  } as RRuleOptions);
}

function occurrencesBetween(series: SeriesRow, from: Date, to: Date): Date[] {
  if (from.getTime() > to.getTime()) return [];
  try {
    return ruleOf(series).between(from, to, true);
  } catch {
    return [];
  }
}

async function materializeOccurrences(
  db: PgDb,
  series: SeriesRow,
  from: Date,
  to: Date,
  now: Date,
): Promise<WorkItemRow[]> {
  const occurrences = occurrencesBetween(series, from, to);
  if (occurrences.length === 0) return [];
  const created: WorkItemRow[] = [];
  for (const occurrence of occurrences) {
    const row = (
      await db
        .insert(workItems)
        .values({
          projectId: series.projectId,
          objectiveId: series.objectiveId,
          parentId: null,
          title: series.title,
          description: series.description,
          status: "todo",
          ownerId: series.ownerId,
          dueAt: occurrence,
          allDay: series.allDay,
          reminderOffsetsMinutes: series.reminderOffsetsMinutes,
          recurrenceSeriesId: series.id,
          occurrenceAt: occurrence,
          position: 1,
          originCheckInId: null,
          completedAt: null,
          createdBy: series.createdBy,
          updatedBy: series.createdBy,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing()
        .returning()
    )[0];
    if (!row) continue;
    created.push(row);
    await replaceRemindersForWorkItem(db, series.projectId, row, now);
    await writeActivity(db, {
      projectId: series.projectId,
      objectiveId: series.objectiveId,
      workItemId: row.id,
      actorId: series.createdBy,
      kind: "work_item.created",
      data: { title: row.title, generated: true, recurrenceSeriesId: series.id },
      now,
    });
  }
  return created;
}

/** Materialize active series occurrences for a visible calendar range and the next horizon. */
export async function ensureOccurrencesForProject(
  db: PgDb,
  projectId: string,
  from: Date,
  to: Date,
  now: Date = new Date(),
): Promise<void> {
  const seriesRows = await db
    .select()
    .from(recurringTaskSeries)
    .where(and(eq(recurringTaskSeries.projectId, projectId), eq(recurringTaskSeries.active, true)));
  if (seriesRows.length === 0) return;
  const baseStart = Math.min(from.getTime(), now.getTime() - 30 * DAY_MS);
  const horizon = Math.max(to.getTime() + 7 * DAY_MS, now.getTime() + SERIES_HORIZON_DAYS * DAY_MS);
  for (const series of seriesRows) {
    const start = new Date(Math.max(series.dtstart.getTime(), baseStart));
    const end = new Date(horizon);
    if (start.getTime() > end.getTime()) continue;
    await materializeOccurrences(db, series, start, end, now);
  }
}

type CreateRecurringInput = CreateWorkItemInput & { objectiveId?: number | null };

/** Create a series, materialize its first 90 days and return the first generated task. */
export async function createRecurringTask(
  db: PgDb,
  ctx: ProjectContext,
  input: CreateRecurringInput,
): Promise<WorkItem> {
  const recurrence = input.recurrence;
  if (!recurrence) throw badRequest("缺少重复规则");
  const title = input.title.trim();
  if (!title) throw badRequest("任务标题不能为空");
  if (title.length > 200) throw badRequest("任务标题最多 200 个字符");
  if (input.parentId != null) throw badRequest("定期任务暂不支持作为子任务");
  if (input.dueAt == null) throw badRequest("定期任务必须先设置截止日期");
  const dtstart = new Date(input.dueAt);
  if (Number.isNaN(dtstart.getTime())) throw badRequest("截止日期不合法");
  const objectiveId = input.objectiveId ?? null;
  if (objectiveId != null) {
    const objective = (
      await db
        .select({ id: objectives.id })
        .from(objectives)
        .where(and(eq(objectives.projectId, ctx.projectId), eq(objectives.id, objectiveId)))
        .limit(1)
    )[0];
    if (!objective) throw notFound("目标不存在");
  }
  const allDay = input.allDay ?? true;
  const timezone = process.env.TZ?.trim() || "Asia/Shanghai";
  const reminderOffsets = normalizeReminderOffsets(input.reminderOffsetsMinutes);
  const rrule = buildRRuleText(recurrence, dtstart);
  const now = new Date();
  const ownerId = input.ownerId ?? ctx.userId;
  const series = (
    await db
      .insert(recurringTaskSeries)
      .values({
        projectId: ctx.projectId,
        objectiveId,
        title,
        description: input.description?.trim() || null,
        ownerId,
        rrule,
        timezone,
        dtstart,
        allDay,
        reminderOffsetsMinutes: reminderOffsets,
        active: true,
        createdBy: ctx.userId,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
  )[0];
  if (!series) throw notFound("定期任务创建失败");

  const horizon = new Date(
    Math.max(now.getTime() + SERIES_HORIZON_DAYS * DAY_MS, dtstart.getTime() + SERIES_HORIZON_DAYS * DAY_MS),
  );
  const windowStart = new Date(Math.max(dtstart.getTime(), now.getTime() - 30 * DAY_MS));
  let rows = await materializeOccurrences(db, series, windowStart, horizon, now);
  if (rows.length === 0) {
    rows = await db
      .select()
      .from(workItems)
      .where(
        and(
          eq(workItems.projectId, ctx.projectId),
          eq(workItems.recurrenceSeriesId, series.id),
        ),
      )
      .orderBy(asc(workItems.occurrenceAt))
      .limit(1);
  }
  rows.sort((a, b) => (a.occurrenceAt?.getTime() ?? 0) - (b.occurrenceAt?.getTime() ?? 0));
  const first = rows[0];
  if (!first) throw badRequest("重复规则没有产生任务，请检查重复设置");
  const actors = await loadActors(db, [first.ownerId]);
  return toWorkItem(first, actorOf(actors, first.ownerId));
}
