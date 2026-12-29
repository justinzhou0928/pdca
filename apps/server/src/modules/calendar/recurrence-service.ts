import { and, asc, eq, gte, isNull, lt, lte, sql } from "drizzle-orm";
import { Temporal } from "@js-temporal/polyfill";
import { RRuleTemporal } from "rrule-temporal";
import {
  DAY_MS,
  type CreateWorkItemInput,
  type RecurrenceInput,
  type WorkItem,
} from "@pdca/shared";
import { readServerConfig } from "../../infra/config.js";
import type { PgDb, PgPool, ProjectContext } from "../../infra/db.js";
import { actorOf, loadActors } from "../../infra/actors.js";
import { badRequest, notFound } from "../../infra/errors.js";
import { projects } from "../access/schema.js";
import { objectives } from "../objectives/schema.js";
import { writeActivity } from "../timeline/write.js";
import { toWorkItem, type WorkItemRow } from "../work/dto.js";
import { workItems } from "../work/schema.js";
import { normalizeReminderOffsets, reconcileRemindersForWorkItem } from "./reminder-service.js";
import { recurringTaskSeries } from "./schema.js";
import { isValidIanaTimeZone } from "./schemas.js";

export const SERIES_HORIZON_DAYS = 90;
export const SERIES_BACKFILL_DAYS = 30;
const EXTENSION_GRACE_MS = DAY_MS;
const MATERIALIZE_LOCK = 73_821_121;

type SeriesRow = typeof recurringTaskSeries.$inferSelect;

function toZoned(date: Date, timezone: string): Temporal.ZonedDateTime {
  return Temporal.Instant.fromEpochMilliseconds(date.getTime()).toZonedDateTimeISO(timezone);
}

/** Build the stored RRULE line (without DTSTART) using an explicit IANA timezone. */
export function buildRRuleText(input: RecurrenceInput, dtstart: Date, timezone: string): string {
  let rule: RRuleTemporal<ReturnType<typeof toZoned>>;
  try {
    rule = new RRuleTemporal({
      freq: input.freq,
      dtstart: toZoned(dtstart, timezone),
      tzid: timezone,
      interval: input.interval ?? 1,
      ...(input.freq === "WEEKLY" && input.weekdays?.length ? { byDay: [...input.weekdays] } : {}),
      ...(input.freq === "MONTHLY" && input.monthDay != null
        ? { byMonthDay: [input.monthDay] }
        : {}),
      ...(input.count != null ? { count: input.count } : {}),
      ...(input.until != null ? { until: toZoned(new Date(input.until), timezone) } : {}),
      temporal: Temporal,
    });
  } catch (error) {
    throw badRequest(`无法生成重复规则：${(error as Error).message}`);
  }
  const line = rule
    .toString()
    .split("\n")
    .find((item) => item.startsWith("RRULE:"));
  if (!line) throw badRequest("无法生成重复规则");
  return line.replace(/^RRULE:/, "");
}

function ruleOf(series: Pick<SeriesRow, "rrule" | "timezone" | "dtstart">) {
  try {
    return new RRuleTemporal({
      rruleString: series.rrule,
      dtstart: toZoned(series.dtstart, series.timezone),
      tzid: series.timezone,
      temporal: Temporal,
      strict: true,
    });
  } catch (error) {
    throw badRequest(`任务的重复规则无效：${(error as Error).message}`);
  }
}

/** Occurrences are always computed in the series timezone, independent of process.env.TZ. */
export function occurrencesBetween(
  series: Pick<SeriesRow, "rrule" | "timezone" | "dtstart">,
  from: Date,
  to: Date,
  inclusive = true,
): Date[] {
  if (from.getTime() > to.getTime()) return [];
  return ruleOf(series)
    .between(from, to, inclusive)
    .map((occurrence) => new Date(occurrence.epochMilliseconds));
}

async function materializeOccurrences(
  db: PgDb,
  series: SeriesRow,
  from: Date,
  to: Date,
  now: Date,
  excludeAtOrBefore?: Date,
): Promise<WorkItemRow[]> {
  const occurrences = occurrencesBetween(series, from, to).filter(
    (occurrence) => !excludeAtOrBefore || occurrence.getTime() > excludeAtOrBefore.getTime(),
  );
  if (occurrences.length === 0) return [];

  const existingRows = await db
    .select({ occurrenceAt: workItems.occurrenceAt })
    .from(workItems)
    .where(
      and(
        eq(workItems.projectId, series.projectId),
        eq(workItems.recurrenceSeriesId, series.id),
        gte(workItems.occurrenceAt, from),
        lte(workItems.occurrenceAt, to),
      ),
    );
  const existing = new Set(
    existingRows
      .map((row) => row.occurrenceAt?.getTime())
      .filter((value): value is number => value !== undefined),
  );

  const created: WorkItemRow[] = [];
  for (const occurrence of occurrences) {
    if (existing.has(occurrence.getTime())) continue;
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
    await reconcileRemindersForWorkItem(db, series.projectId, row, now);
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

/**
 * Materialize all active series into a bounded window. Runs under the shared transaction lock;
 * the cursor `materialized_until` prevents deleted occurrences from being resurrected.
 */
export async function materializeRecurringTasks(
  pool: PgPool,
  now: Date = new Date(),
): Promise<number> {
  return pool.transaction(async (db) => {
    await db.execute(sql`select pg_advisory_xact_lock(${MATERIALIZE_LOCK})`);
    const horizon = new Date(now.getTime() + SERIES_HORIZON_DAYS * DAY_MS);
    const threshold = new Date(horizon.getTime() - EXTENSION_GRACE_MS);
    const candidates = await db
      .select({
        id: recurringTaskSeries.id,
        projectId: recurringTaskSeries.projectId,
        objectiveId: recurringTaskSeries.objectiveId,
      })
      .from(recurringTaskSeries)
      .innerJoin(
        projects,
        and(eq(projects.id, recurringTaskSeries.projectId), isNull(projects.archivedAt)),
      )
      .where(
        and(
          eq(recurringTaskSeries.active, true),
          lt(recurringTaskSeries.materializedUntil, threshold),
        ),
      )
      .orderBy(asc(recurringTaskSeries.materializedUntil))
      .limit(100);

    let createdCount = 0;
    for (const candidate of candidates) {
      try {
        // One bad series must not roll back the whole batch. Each series commits through its
        // own savepoint inside the outer advisory-locked transaction.
        createdCount += await db.transaction(async (tx) => {
          if (candidate.objectiveId !== null) {
            const objective = (
              await tx
                .select({ status: objectives.status })
                .from(objectives)
                .where(
                  and(
                    eq(objectives.projectId, candidate.projectId),
                    eq(objectives.id, candidate.objectiveId),
                  ),
                )
                .limit(1)
                .for("update")
            )[0];
            if (!objective || objective.status === "achieved" || objective.status === "cancelled") {
              await tx
                .update(recurringTaskSeries)
                .set({ active: false, updatedAt: now })
                .where(eq(recurringTaskSeries.id, candidate.id));
              return 0;
            }
          }
          const series = (
            await tx
              .select()
              .from(recurringTaskSeries)
              .where(eq(recurringTaskSeries.id, candidate.id))
              .limit(1)
              .for("update")
          )[0];
          if (!series?.active) return 0;
          if (series.materializedUntil.getTime() >= threshold.getTime()) return 0;
          const windowStart = new Date(
            Math.max(
              series.dtstart.getTime(),
              series.materializedUntil.getTime(),
              now.getTime() - SERIES_BACKFILL_DAYS * DAY_MS,
            ),
          );
          const rows =
            windowStart.getTime() <= horizon.getTime()
              ? await materializeOccurrences(
                  tx,
                  series,
                  windowStart,
                  horizon,
                  now,
                  series.materializedUntil,
                )
              : [];
          await tx
            .update(recurringTaskSeries)
            .set({ materializedUntil: horizon, updatedAt: now })
            .where(eq(recurringTaskSeries.id, series.id));
          return rows.length;
        });
      } catch (error) {
        console.error(`[recurrence] 系列 ${candidate.id} 生成失败，跳过本次批次`, error);
      }
    }
    return createdCount;
  });
}

type CreateRecurringInput = CreateWorkItemInput & { objectiveId?: number | null };

/** Create a series, materialize its first bounded window and return the first generated task. */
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
        .select()
        .from(objectives)
        .where(and(eq(objectives.projectId, ctx.projectId), eq(objectives.id, objectiveId)))
        .limit(1)
        .for("update")
    )[0];
    if (!objective) throw notFound("目标不存在");
    if (objective.status === "achieved" || objective.status === "cancelled") {
      throw badRequest("目标已关闭，不能创建定期任务");
    }
  }
  const allDay = input.allDay ?? true;
  const timezone = recurrence.timezone?.trim() || readServerConfig().timezone;
  if (!isValidIanaTimeZone(timezone)) throw badRequest("时区必须是有效的 IANA 时区");
  const reminderOffsets = normalizeReminderOffsets(input.reminderOffsetsMinutes);
  const rrule = buildRRuleText(recurrence, dtstart, timezone);
  const now = new Date();
  // dtstart is the rule anchor, not necessarily an occurrence (e.g. a weekly rule whose
  // selected weekday differs from the due date). Include the real first occurrence in the
  // initial window even when the start date is far in the future.
  const firstOccurrence = ruleOf({ rrule, timezone, dtstart }).next(dtstart, true);
  if (!firstOccurrence) throw badRequest("重复规则没有产生任务，请检查重复设置");
  const horizon = new Date(
    Math.max(now.getTime() + SERIES_HORIZON_DAYS * DAY_MS, firstOccurrence.epochMilliseconds),
  );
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
        materializedUntil: horizon,
        createdBy: ctx.userId,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
  )[0];
  if (!series) throw notFound("定期任务创建失败");

  const windowStart = new Date(
    Math.max(dtstart.getTime(), now.getTime() - SERIES_BACKFILL_DAYS * DAY_MS),
  );
  let rows = await materializeOccurrences(db, series, windowStart, horizon, now);
  if (rows.length === 0) {
    rows = await db
      .select()
      .from(workItems)
      .where(
        and(eq(workItems.projectId, ctx.projectId), eq(workItems.recurrenceSeriesId, series.id)),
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
