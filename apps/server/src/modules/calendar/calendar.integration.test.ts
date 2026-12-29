import { randomUUID } from "node:crypto";
import { and, eq, gte, lte } from "drizzle-orm";
import type { Hono } from "hono";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DAY_MS } from "@pdca/shared";
import type { PgPool } from "../../infra/db.js";
import type { AppEnv, SessionUser } from "../../infra/http.js";
import { createTestDatabase } from "../../test/database.js";
import { jsonRequest, seedTestUser, testApp } from "../../test/app.js";
import { buildRRuleText, materializeRecurringTasks } from "./recurrence-service.js";
import { recurringTaskSeries } from "./schema.js";
import { workItems } from "../work/schema.js";

type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;

let db: TestDatabase;

async function setup(): Promise<{ user: SessionUser; app: Hono<AppEnv>; projectId: string }> {
  const user = await seedTestUser(db.pool, `calendar-${randomUUID()}@example.test`);
  const app = await testApp(db.pool, user);
  const response = await app.request(jsonRequest("/api/projects", "POST", { name: "日历项目" }));
  expect(response.status).toBe(201);
  const project = (await response.json()) as { id: string };
  return { user, app, projectId: project.id };
}

async function countOccurrences(pool: PgPool, seriesId: string): Promise<number> {
  const result = await pool.exclusive(() =>
    pool.query<{ count: string }>(
      "select count(*)::text as count from app.work_items where recurrence_series_id = $1",
      [seriesId],
    ),
  );
  return Number(result.rows[0]?.count ?? 0);
}

describe("bounded recurring task materialization", () => {
  beforeAll(async () => {
    db = await createTestDatabase();
  });

  afterAll(async () => {
    await db.cleanup();
  });

  beforeEach(async () => {
    await db.reset();
  });

  it("creates only the bounded 30-back/90-forward window instead of backfilling years", async () => {
    const { user, projectId } = await setup();
    const { createRecurringTask } = await import("./recurrence-service.js");
    const now = new Date();
    const first = await db.pool.transaction((tx) =>
      createRecurringTask(
        tx,
        { projectId, userId: user.id, role: "owner" },
        {
          title: "很久以前开始的每日任务",
          dueAt: now.getTime() - 365 * DAY_MS,
          allDay: true,
          recurrence: { freq: "DAILY" },
        },
      ),
    );
    expect(first.id).toBeGreaterThan(0);
    const result = await db.pool.exclusive(() =>
      db.pool.query<{ count: string; min: Date; max: Date }>(
        "select count(*)::text as count, min(occurrence_at) as min, max(occurrence_at) as max from app.work_items",
      ),
    );
    const row = result.rows[0]!;
    expect(Number(row.count)).toBeLessThanOrEqual(125);
    expect(row.min.getTime()).toBeGreaterThanOrEqual(now.getTime() - 31 * DAY_MS);
    expect(row.max.getTime()).toBeLessThanOrEqual(now.getTime() + 91 * DAY_MS);
  });

  it("keeps calendar GET read-only even for a far-future range", async () => {
    const { user, app, projectId } = await setup();
    const { createRecurringTask } = await import("./recurrence-service.js");
    const now = new Date();
    const first = await db.pool.transaction((tx) =>
      createRecurringTask(
        tx,
        { projectId, userId: user.id, role: "owner" },
        {
          title: "只读日历验证",
          dueAt: now.getTime(),
          allDay: true,
          recurrence: { freq: "DAILY" },
        },
      ),
    );
    const seriesRow = await db.pool.exclusive(() =>
      db.pool.query<{ recurrence_series_id: string }>(
        "select recurrence_series_id from app.work_items where id = $1",
        [first.id],
      ),
    );
    const seriesId = seriesRow.rows[0]!.recurrence_series_id;
    const before = await countOccurrences(db.pool, seriesId);
    const response = await app.request(
      `http://127.0.0.1:3000/api/calendar?from=${now.getTime() + 300 * DAY_MS}&to=${now.getTime() + 379 * DAY_MS}&scope=all`,
    );
    expect(response.status).toBe(200);
    expect(await countOccurrences(db.pool, seriesId)).toBe(before);
  });

  it("extends a stale series in a bounded window and never resurrects a deleted occurrence", async () => {
    const { user, projectId } = await setup();
    const timezone = "Asia/Shanghai";
    const dtstart = new Date("2019-01-01T01:00:00.000Z");
    const rrule = buildRRuleText({ freq: "DAILY" }, dtstart, timezone);
    const series = await db.pool.transaction(async (tx) => {
      const rows = await tx
        .insert(recurringTaskSeries)
        .values({
          id: randomUUID(),
          projectId,
          objectiveId: null,
          title: "长期每日任务",
          ownerId: user.id,
          rrule,
          timezone,
          dtstart,
          allDay: true,
          reminderOffsetsMinutes: [],
          active: true,
          materializedUntil: new Date("2020-01-02T00:00:00.000Z"),
          createdBy: user.id,
          createdAt: dtstart,
          updatedAt: dtstart,
        })
        .returning();
      return rows[0]!;
    });
    const firstNow = new Date("2026-12-28T10:00:00.000Z");
    const created = await materializeRecurringTasks(db.pool, firstNow);
    expect(created).toBeLessThanOrEqual(125);
    expect(created).toBeGreaterThan(100);
    const firstCount = await countOccurrences(db.pool, series.id);
    expect(firstCount).toBe(created);
    const afterFirst = await db.pool.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(recurringTaskSeries)
        .where(eq(recurringTaskSeries.id, series.id));
      return rows[0]!;
    });
    expect(afterFirst.materializedUntil.toISOString()).toBe(
      new Date(firstNow.getTime() + 90 * DAY_MS).toISOString(),
    );
    const stale = await db.pool.exclusive(() =>
      db.pool.query<{ min: Date }>(
        "select min(occurrence_at) as min from app.work_items where recurrence_series_id = $1",
        [series.id],
      ),
    );
    expect(stale.rows[0]!.min.getTime()).toBeGreaterThan(firstNow.getTime() - 30 * DAY_MS);

    await materializeRecurringTasks(db.pool, firstNow);
    expect(await countOccurrences(db.pool, series.id)).toBe(firstCount);

    const target = await db.pool.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(workItems)
        .where(
          and(
            eq(workItems.recurrenceSeriesId, series.id),
            gte(workItems.occurrenceAt, new Date(firstNow.getTime() + 10 * DAY_MS)),
            lte(workItems.occurrenceAt, new Date(firstNow.getTime() + 11 * DAY_MS)),
          ),
        )
        .limit(1);
      return rows[0]!;
    });
    const deletedAt = target.occurrenceAt!;
    await db.pool.transaction((tx) => tx.delete(workItems).where(eq(workItems.id, target.id)));
    const secondNow = new Date(firstNow.getTime() + 2 * DAY_MS);
    await materializeRecurringTasks(db.pool, secondNow);
    const resurrected = await db.pool.exclusive(() =>
      db.pool.query<{ id: number }>(
        "select id from app.work_items where recurrence_series_id = $1 and occurrence_at = $2",
        [series.id, deletedAt],
      ),
    );
    expect(resurrected.rows).toHaveLength(0);
  });

  it("runs the background scheduler and can be stopped", async () => {
    const { user, projectId } = await setup();
    const now = new Date("2026-12-28T10:00:00.000Z");
    const dtstart = new Date(now.getTime() - 3_600_000);
    const timezone = "Asia/Shanghai";
    const series = await db.pool.transaction(async (tx) => {
      const rows = await tx
        .insert(recurringTaskSeries)
        .values({
          id: randomUUID(),
          projectId,
          objectiveId: null,
          title: "后台调度任务",
          ownerId: user.id,
          rrule: buildRRuleText({ freq: "DAILY", count: 1 }, dtstart, timezone),
          timezone,
          dtstart,
          allDay: true,
          reminderOffsetsMinutes: [],
          active: true,
          materializedUntil: new Date(dtstart.getTime() - 60_000),
          createdBy: user.id,
          createdAt: dtstart,
          updatedAt: dtstart,
        })
        .returning();
      return rows[0]!;
    });
    const { startRecurringScheduler } = await import("./recurrence-scheduler.js");
    const stop = startRecurringScheduler(db.pool, { intervalMs: 60_000, now: () => now });
    try {
      let count = 0;
      for (let attempt = 0; attempt < 50; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        count = await countOccurrences(db.pool, series.id);
        if (count > 0) break;
      }
      expect(count).toBe(1);
    } finally {
      stop();
    }
  });

  it("persists the creating client's IANA timezone and rejects invalid zones", async () => {
    const { app, projectId } = await setup();
    const headers = { "x-project-id": projectId };
    const createSeries = (timezone?: string) =>
      app.request(
        jsonRequest(
          "/api/work-items",
          "POST",
          {
            title: "浏览器时区系列",
            dueAt: Date.now(),
            allDay: true,
            recurrence: {
              freq: "WEEKLY",
              weekdays: ["MO"],
              count: 2,
              ...(timezone ? { timezone } : {}),
            },
          },
          headers,
        ),
      );

    const created = await createSeries("America/New_York");
    expect(created.status).toBe(201);
    const item = (await created.json()) as { recurrenceSeriesId: string };
    const stored = await db.pool.exclusive(() =>
      db.pool.query<{ timezone: string }>(
        "select timezone from app.recurring_task_series where id = $1",
        [item.recurrenceSeriesId],
      ),
    );
    expect(stored.rows[0]?.timezone).toBe("America/New_York");

    const fallback = await createSeries();
    expect(fallback.status).toBe(201);
    const fallbackItem = (await fallback.json()) as { recurrenceSeriesId: string };
    const fallbackStored = await db.pool.exclusive(() =>
      db.pool.query<{ timezone: string }>(
        "select timezone from app.recurring_task_series where id = $1",
        [fallbackItem.recurrenceSeriesId],
      ),
    );
    expect(fallbackStored.rows[0]?.timezone).toBe("Asia/Shanghai");

    const invalid = await createSeries("Not/AZone");
    expect(invalid.status).toBe(400);
  });

  it("materializes a far-future weekly rule whose selected weekday follows dtstart", async () => {
    const { user, projectId } = await setup();
    const { createRecurringTask } = await import("./recurrence-service.js");
    const dueAt = Date.now() + 200 * DAY_MS;
    const codes = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;
    const nextWeekday = codes[(new Date(dueAt).getUTCDay() + 1) % 7]!;
    const created = await db.pool.transaction((tx) =>
      createRecurringTask(
        tx,
        { projectId, userId: user.id, role: "owner" },
        {
          title: "远期每周任务",
          dueAt,
          allDay: false,
          recurrence: { freq: "WEEKLY", weekdays: [nextWeekday], count: 1, timezone: "UTC" },
        },
      ),
    );
    expect(created.occurrenceAt).not.toBeNull();
    expect(created.occurrenceAt!).toBeGreaterThan(dueAt);
    expect(created.occurrenceAt!).toBeLessThanOrEqual(dueAt + DAY_MS);
  });

  it("stops materializing series in archived projects and resumes after restore", async () => {
    const { user, projectId } = await setup();
    const { createRecurringTask } = await import("./recurrence-service.js");
    const now = new Date();
    const first = await db.pool.transaction((tx) =>
      createRecurringTask(
        tx,
        { projectId, userId: user.id, role: "owner" },
        {
          title: "归档项目周期任务",
          dueAt: now.getTime(),
          allDay: true,
          recurrence: { freq: "DAILY" },
        },
      ),
    );
    const seriesId = first.recurrenceSeriesId!;
    const before = await countOccurrences(db.pool, seriesId);
    await db.pool.exclusive(async () => {
      await db.pool.query("update app.projects set archived_at = now() where id = $1", [projectId]);
      await db.pool.query(
        "update app.recurring_task_series set materialized_until = now() - interval '2 days' where id = $1",
        [seriesId],
      );
    });
    expect(await materializeRecurringTasks(db.pool, now)).toBe(0);
    expect(await countOccurrences(db.pool, seriesId)).toBe(before);

    await db.pool.exclusive(() =>
      db.pool.query("update app.projects set archived_at = null where id = $1", [projectId]),
    );
    // Existing occurrences are already materialized up to now+90d; advancing the clock must
    // extend the horizon again once the project is restored.
    const later = new Date(now.getTime() + 2 * DAY_MS);
    expect(await materializeRecurringTasks(db.pool, later)).toBeGreaterThan(0);
    expect(await countOccurrences(db.pool, seriesId)).toBeGreaterThan(before);
  });

  it("isolates a broken series so healthy series still materialize", async () => {
    const { user, projectId } = await setup();
    const timezone = "Asia/Shanghai";
    const now = new Date();
    const dtstart = new Date(now.getTime() - 3 * DAY_MS);
    await db.pool.exclusive(async () => {
      await db.pool.query(
        `insert into app.recurring_task_series
           (id, project_id, objective_id, title, owner_id, rrule, timezone, dtstart, all_day,
            reminder_offsets_minutes, active, materialized_until, created_by, created_at, updated_at)
         values ($1, $2, null, '损坏系列', $3, 'FREQ=NOTREAL', $4, $5, true, '[]'::jsonb, true,
                 $6, $3, $7, $7)`,
        [
          randomUUID(),
          projectId,
          user.id,
          timezone,
          dtstart,
          new Date(now.getTime() - 5 * DAY_MS),
          now,
        ],
      );
      await db.pool.query(
        `insert into app.recurring_task_series
           (id, project_id, objective_id, title, owner_id, rrule, timezone, dtstart, all_day,
            reminder_offsets_minutes, active, materialized_until, created_by, created_at, updated_at)
         values ($1, $2, null, '健康系列', $3, $4, $5, $6, true, '[]'::jsonb, true, $7, $3, $8, $8)`,
        [
          randomUUID(),
          projectId,
          user.id,
          buildRRuleText({ freq: "DAILY" }, dtstart, timezone),
          timezone,
          dtstart,
          new Date(now.getTime() - 4 * DAY_MS),
          now,
        ],
      );
    });
    expect(await materializeRecurringTasks(db.pool, now)).toBeGreaterThan(0);
    const healthy = await db.pool.exclusive(() =>
      db.pool.query<{ count: string }>(
        "select count(*)::text as count from app.work_items where title = '健康系列'",
      ),
    );
    expect(Number(healthy.rows[0]?.count ?? 0)).toBeGreaterThan(0);
  });
});
