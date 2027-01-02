import { randomUUID } from "node:crypto";
import type { Hono } from "hono";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DAY_MS, type CalendarResponse } from "@pdca/shared";
import type { AppEnv, SessionUser } from "../../infra/http.js";
import { createTestDatabase } from "../../test/database.js";
import { jsonRequest, seedTestUser, testApp } from "../../test/app.js";

type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;
let db: TestDatabase;

async function setup(): Promise<{ user: SessionUser; app: Hono<AppEnv>; projectId: string }> {
  const user = await seedTestUser(db.pool, `deadline-${randomUUID()}@example.test`);
  const app = await testApp(db.pool, user);
  const response = await app.request(jsonRequest("/api/projects", "POST", { name: "截止日项目" }));
  expect(response.status).toBe(201);
  return { user, app, projectId: ((await response.json()) as { id: string }).id };
}

async function createObjective(app: Hono<AppEnv>, body: Record<string, unknown>): Promise<number> {
  const response = await app.request(jsonRequest("/api/objectives", "POST", body));
  expect(response.status).toBe(201);
  return ((await response.json()) as { id: number }).id;
}

async function loadCalendar(
  app: Hono<AppEnv>,
  from: number,
  to: number,
): Promise<CalendarResponse> {
  const response = await app.request(
    `http://127.0.0.1:3000/api/calendar?from=${from}&to=${to}&scope=all`,
  );
  expect(response.status).toBe(200);
  return (await response.json()) as CalendarResponse;
}

describe("objective deadlines on the calendar", () => {
  beforeAll(async () => {
    db = await createTestDatabase();
  });

  afterAll(async () => {
    await db.cleanup();
  });

  beforeEach(async () => {
    await db.reset();
  });

  it("projects active objective due dates and skips cancelled ones", async () => {
    const { app } = await setup();
    const now = Date.now();
    const dueAt = now + 5 * DAY_MS;
    const activeId = await createObjective(app, {
      title: "二期照片上传系统问题",
      successCriteria: "全部照片都能上传成功",
      dueAt,
    });
    const cancelledId = await createObjective(app, {
      title: "已终止的目标",
      successCriteria: "不适用",
      dueAt,
    });
    await db.pool.exclusive(() =>
      db.pool.query(
        "update app.objectives set status = 'cancelled', closed_at = now() where id = $1",
        [cancelledId],
      ),
    );

    const data = await loadCalendar(app, now, now + 10 * DAY_MS);
    const deadline = data.events.find((event) => event.key === `objective-due:${activeId}`);
    expect(deadline).toMatchObject({
      kind: "objective_due",
      id: activeId,
      title: "目标截止 · 二期照片上传系统问题",
      allDay: true,
      status: "on_track",
      overdue: false,
      objectiveId: activeId,
    });
    expect(deadline?.at).toBe(dueAt);
    expect(data.events.some((event) => event.key === `objective-due:${cancelledId}`)).toBe(false);
  });

  it("flags overdue deadlines while keeping check-in events", async () => {
    const { app } = await setup();
    const now = Date.now();
    const id = await createObjective(app, {
      title: "已过截止日但还在推进",
      successCriteria: "留下可验证的证据",
      dueAt: now - 2 * DAY_MS,
      nextCheckAt: now + 2 * DAY_MS,
    });

    const data = await loadCalendar(app, now - 5 * DAY_MS, now + 5 * DAY_MS);
    const deadline = data.events.find((event) => event.kind === "objective_due");
    const checkin = data.events.find((event) => event.kind === "checkin");
    expect(deadline).toMatchObject({ id, overdue: true, allDay: true });
    expect(checkin?.key).toBe(`checkin:${id}`);
    expect(data.events.map((event) => event.key)).toContain(`objective-due:${id}`);
  });

  it("omits deadlines outside the requested range", async () => {
    const { app } = await setup();
    const now = Date.now();
    const id = await createObjective(app, {
      title: "下个月才到期",
      successCriteria: "按时完成",
      dueAt: now + 30 * DAY_MS,
    });
    const data = await loadCalendar(app, now, now + 10 * DAY_MS);
    expect(data.events.some((event) => event.key === `objective-due:${id}`)).toBe(false);
  });
});
