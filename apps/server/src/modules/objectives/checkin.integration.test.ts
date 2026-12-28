import { randomUUID } from "node:crypto";
import type { Hono } from "hono";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase } from "../../test/database.js";
import { jsonRequest, seedTestUser, testApp } from "../../test/app.js";
import type { AppEnv, SessionUser } from "../../infra/http.js";

type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;
let db: TestDatabase;

async function setup(): Promise<{ user: SessionUser; app: Hono<AppEnv>; projectId: string }> {
  const user = await seedTestUser(db.pool, `checkin-${randomUUID()}@example.test`);
  const app = await testApp(db.pool, user);
  const response = await app.request(jsonRequest("/api/projects", "POST", { name: "检查项目" }));
  expect(response.status).toBe(201);
  return { user, app, projectId: ((await response.json()) as { id: string }).id };
}

async function createObjective(app: Hono<AppEnv>, title = "测试目标"): Promise<number> {
  const response = await app.request(
    jsonRequest("/api/objectives", "POST", {
      title,
      successCriteria: "完成验证并留下证据",
    }),
  );
  expect(response.status).toBe(201);
  return ((await response.json()) as { id: number }).id;
}

async function createObjectiveTask(
  app: Hono<AppEnv>,
  objectiveId: number,
  body: Record<string, unknown>,
): Promise<number> {
  const response = await app.request(
    jsonRequest(`/api/objectives/${objectiveId}/work-items`, "POST", body),
  );
  expect(response.status).toBe(201);
  return ((await response.json()) as { id: number }).id;
}

async function countRows(sql: string, params: unknown[] = []): Promise<number> {
  const result = await db.pool.exclusive(() =>
    db.pool.query<{ count: string }>(sql, params),
  );
  return Number(result.rows[0]?.count ?? 0);
}

describe("objective lifecycle and consistency", () => {
  beforeAll(async () => {
    db = await createTestDatabase();
  });

  afterAll(async () => {
    await db.cleanup();
  });

  beforeEach(async () => {
    await db.reset();
  });

  it("is idempotent, closes all work atomically, and keeps reopened series inactive", async () => {
    const { user, app, projectId } = await setup();
    const objectiveId = await createObjective(app);
    const now = Date.now();
    const taskId = await createObjectiveTask(app, objectiveId, {
      title: "待办任务",
      dueAt: now + 3_600_000,
      reminderOffsetsMinutes: [0],
    });
    await createObjectiveTask(app, objectiveId, {
      title: "重复任务",
      dueAt: now + 3_600_000,
      recurrence: { freq: "DAILY" },
      reminderOffsetsMinutes: [0],
    });
    expect(await countRows("select count(*)::text as count from app.reminders")).toBeGreaterThan(0);
    expect(
      await countRows(
        "select count(*)::text as count from app.recurring_task_series where project_id = $1 and active = true",
        [projectId],
      ),
    ).toBe(1);

    const body = {
      clientRequestId: randomUUID(),
      status: "on_track",
      result: "已完成验收",
      decision: "complete",
      retrospective: "保留可复用证据",
    };
    const closed = await app.request(
      jsonRequest(`/api/objectives/${objectiveId}/check-ins`, "POST", body),
    );
    expect(closed.status).toBe(201);
    const first = (await closed.json()) as {
      checkIn: { id: number };
      objective: { status: string };
      followUp: unknown;
    };
    expect(first.objective.status).toBe("achieved");
    expect(first.followUp).toBeNull();

    const retried = await app.request(
      jsonRequest(`/api/objectives/${objectiveId}/check-ins`, "POST", body),
    );
    expect(retried.status).toBe(201);
    expect(((await retried.json()) as { checkIn: { id: number } }).checkIn.id).toBe(
      first.checkIn.id,
    );
    expect(
      await countRows("select count(*)::text as count from app.check_ins where objective_id = $1", [
        objectiveId,
      ]),
    ).toBe(1);
    expect(
      await countRows("select count(*)::text as count from app.reminders where project_id = $1", [
        projectId,
      ]),
    ).toBe(0);
    expect(
      await countRows(
        "select count(*)::text as count from app.work_items where objective_id = $1 and status not in ('cancelled', 'done')",
        [objectiveId],
      ),
    ).toBe(0);
    expect(
      await countRows(
        "select count(*)::text as count from app.recurring_task_series where project_id = $1 and active = false",
        [projectId],
      ),
    ).toBe(1);

    const update = await app.request(
      jsonRequest(`/api/work-items/${taskId}`, "PATCH", { title: "关闭后修改" }),
    );
    expect(update.status).toBe(409);
    const worklog = await app.request(
      jsonRequest(`/api/work-items/${taskId}/worklogs`, "POST", { minutes: 30 }),
    );
    expect(worklog.status).toBe(409);
    const recreate = await app.request(
      jsonRequest(`/api/objectives/${objectiveId}/work-items`, "POST", {
        title: "关闭后的新任务",
        dueAt: now + 3_600_000,
      }),
    );
    expect(recreate.status).toBe(409);

    const reopened = await app.request(
      new Request(`http://127.0.0.1:3000/api/objectives/${objectiveId}/reopen`, {
        method: "POST",
        headers: { origin: "http://127.0.0.1:3000" },
      }),
    );
    expect(reopened.status).toBe(200);
    expect(
      await countRows(
        "select count(*)::text as count from app.recurring_task_series where project_id = $1 and active = true",
        [projectId],
      ),
    ).toBe(0);
    expect(
      await countRows(
        "select count(*)::text as count from app.work_items where objective_id = $1 and status = 'cancelled'",
        [objectiveId],
      ),
    ).toBeGreaterThan(1);
    expect(user.id).toBeTruthy();
  });

  it("creates a closing follow-up as an independent task", async () => {
    const { app } = await setup();
    const objectiveId = await createObjective(app);
    const response = await app.request(
      jsonRequest(`/api/objectives/${objectiveId}/check-ins`, "POST", {
        clientRequestId: randomUUID(),
        status: "on_track",
        result: "结束",
        decision: "stop",
        retrospective: "停止原因",
        nextStep: "保留一个独立后续任务",
        createFollowUp: true,
      }),
    );
    expect(response.status).toBe(201);
    const result = (await response.json()) as {
      followUp: { id: number; objectiveId: number | null };
    };
    expect(result.followUp.objectiveId).toBeNull();
    const row = await db.pool.exclusive(() =>
      db.pool.query<{ objective_id: number | null }>(
        "select objective_id from app.work_items where id = $1",
        [result.followUp.id],
      ),
    );
    expect(row.rows[0]?.objective_id).toBeNull();
  });

  it("preserves reminder IDs and read/snooze state on unrelated updates, then resets on reschedule", async () => {
    const { app } = await setup();
    const now = Date.now();
    const response = await app.request(
      jsonRequest("/api/work-items", "POST", {
        title: "有提醒的任务",
        dueAt: now + 2 * 3_600_000,
        allDay: false,
        reminderOffsetsMinutes: [60, 0],
      }),
    );
    expect(response.status).toBe(201);
    const taskId = ((await response.json()) as { id: number }).id;
    const reminders = await db.pool.exclusive(() =>
      db.pool.query<{ id: number; offset_minutes: number; status: string; remind_at: Date }>(
        "select id, offset_minutes, status, remind_at from app.reminders where work_item_id = $1 order by offset_minutes desc",
        [taskId],
      ),
    );
    const readId = reminders.rows[1]!.id;
    const snoozeId = reminders.rows[0]!.id;
    expect(
      (
        await app.request(
          new Request(`http://127.0.0.1:3000/api/reminders/${readId}/read`, {
            method: "POST",
            headers: { origin: "http://127.0.0.1:3000" },
          }),
        )
      ).status,
    ).toBe(204);
    expect(
      (
        await app.request(
          jsonRequest(`/api/reminders/${snoozeId}/snooze`, "POST", { minutes: 30 }),
        )
      ).status,
    ).toBe(200);
    const beforeSnooze = await db.pool.exclusive(() =>
      db.pool.query<{ remind_at: Date }>("select remind_at from app.reminders where id = $1", [snoozeId]),
    );

    const titleUpdate = await app.request(
      jsonRequest(`/api/work-items/${taskId}`, "PATCH", { title: "只改标题" }),
    );
    expect(titleUpdate.status).toBe(200);
    const statusUpdate = await app.request(
      jsonRequest(`/api/work-items/${taskId}`, "PATCH", { status: "doing" }),
    );
    expect(statusUpdate.status).toBe(200);
    const after = await db.pool.exclusive(() =>
      db.pool.query<{ id: number; offset_minutes: number; status: string; remind_at: Date }>(
        "select id, offset_minutes, status, remind_at from app.reminders where work_item_id = $1 order by offset_minutes desc",
        [taskId],
      ),
    );
    expect(after.rows.map((row) => row.id)).toEqual([snoozeId, readId]);
    expect(after.rows[0]!.status).toBe("pending");
    expect(after.rows[0]!.remind_at.getTime()).toBe(beforeSnooze.rows[0]!.remind_at.getTime());
    expect(after.rows[1]!.status).toBe("read");

    const rescheduledDue = now + 3 * 3_600_000;
    expect(
      (
        await app.request(
          jsonRequest(`/api/work-items/${taskId}`, "PATCH", { dueAt: rescheduledDue }),
        )
      ).status,
    ).toBe(200);
    const rescheduled = await db.pool.exclusive(() =>
      db.pool.query<{ id: number; offset_minutes: number; status: string }>(
        "select id, offset_minutes, status from app.reminders where work_item_id = $1 order by offset_minutes desc",
        [taskId],
      ),
    );
    expect(rescheduled.rows.map((row) => row.id)).toEqual([snoozeId, readId]);
    expect(rescheduled.rows.every((row) => row.status === "pending")).toBe(true);

    expect(
      (
        await app.request(
          jsonRequest(`/api/work-items/${taskId}`, "PATCH", { status: "done" }),
        )
      ).status,
    ).toBe(200);
    expect(await countRows("select count(*)::text as count from app.reminders where work_item_id = $1", [taskId])).toBe(0);
  });

  it("logs both status and other field changes, and orders independent tasks", async () => {
    const { app } = await setup();
    const ids: number[] = [];
    for (const title of ["独立 1", "独立 2", "独立 3"]) {
      const response = await app.request(jsonRequest("/api/work-items", "POST", { title }));
      expect(response.status).toBe(201);
      ids.push(((await response.json()) as { id: number }).id);
    }
    const positionsBefore = await db.pool.exclusive(() =>
      db.pool.query<{ id: number; position: number }>(
        "select id, position from app.work_items where objective_id is null order by position, id",
      ),
    );
    expect(positionsBefore.rows.map((row) => row.id)).toEqual(ids);
    const first = ids[0]!;
    const dueAt = Date.now() + 3_600_000;
    const updated = await app.request(
      jsonRequest(`/api/work-items/${first}`, "PATCH", {
        status: "done",
        title: "独立任务已更新",
        dueAt,
      }),
    );
    expect(updated.status).toBe(200);
    const activities = await db.pool.exclusive(() =>
      db.pool.query<{ kind: string; data: { fields?: string[] } }>(
        "select kind, data from app.activities where work_item_id = $1 order by id",
        [first],
      ),
    );
    expect(activities.rows.map((row) => row.kind)).toEqual(
      expect.arrayContaining(["work_item.status_changed", "work_item.updated"]),
    );
    expect(
      activities.rows.find((row) => row.kind === "work_item.updated")?.data.fields,
    ).toEqual(expect.arrayContaining(["title", "dueAt"]));

    const ordered = [ids[2]!, ids[0]!, ids[1]!];
    const reorder = await app.request(
      jsonRequest("/api/work-items/reorder", "POST", {
        objectiveId: null,
        parentId: null,
        orderedIds: ordered,
      }),
    );
    expect(reorder.status).toBe(204);
    const positionsAfter = await db.pool.exclusive(() =>
      db.pool.query<{ id: number; position: number }>(
        "select id, position from app.work_items where objective_id is null order by position, id",
      ),
    );
    expect(positionsAfter.rows.map((row) => row.id)).toEqual(ordered);
    expect(positionsAfter.rows.map((row) => row.position)).toEqual([1, 2, 3]);
  });
});
