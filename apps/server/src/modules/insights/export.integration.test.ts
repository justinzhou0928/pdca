import { randomUUID } from "node:crypto";
import type { Hono } from "hono";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ExportPayload } from "@pdca/shared";
import type { AppEnv } from "../../infra/http.js";
import { createTestDatabase } from "../../test/database.js";
import { jsonRequest, seedTestUser, testApp } from "../../test/app.js";

type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;
let db: TestDatabase;

async function setup(): Promise<{ app: Hono<AppEnv>; projectId: string }> {
  const user = await seedTestUser(db.pool, `export-${randomUUID()}@example.test`);
  const app = await testApp(db.pool, user);
  const response = await app.request(jsonRequest("/api/projects", "POST", { name: "导出项目" }));
  expect(response.status).toBe(201);
  return { app, projectId: ((await response.json()) as { id: string }).id };
}

describe("project export completeness", () => {
  beforeAll(async () => {
    db = await createTestDatabase();
  });

  afterAll(async () => {
    await db.cleanup();
  });

  beforeEach(async () => {
    await db.reset();
  });

  it("exports versioned members, recurring rules and reminders without invitation secrets", async () => {
    const { app, projectId } = await setup();
    const now = Date.now();
    const reminderTask = await app.request(
      jsonRequest("/api/work-items", "POST", {
        title: "有提醒的任务",
        dueAt: now + 3_600_000,
        reminderOffsetsMinutes: [30, 0],
      }),
    );
    expect(reminderTask.status).toBe(201);
    const recurringTask = await app.request(
      jsonRequest("/api/work-items", "POST", {
        title: "重复任务",
        dueAt: now + 7_200_000,
        recurrence: { freq: "DAILY", count: 2 },
        reminderOffsetsMinutes: [15],
      }),
    );
    expect(recurringTask.status).toBe(201);
    const invite = await app.request(
      jsonRequest(`/api/projects/${projectId}/members`, "POST", {
        email: "invitee-export@example.test",
        role: "editor",
      }),
    );
    expect(invite.status).toBe(201);
    const inviteToken = ((await invite.json()) as { inviteToken: string }).inviteToken;

    const response = await app.request("http://127.0.0.1:3000/api/export");
    expect(response.status).toBe(200);
    const payload = (await response.json()) as ExportPayload;
    expect(payload.schemaVersion).toBe(1);
    expect(payload.members).toHaveLength(2);
    expect(payload.members.some((member) => member.email === "invitee-export@example.test")).toBe(
      true,
    );
    expect(payload.recurringSeries).toHaveLength(1);
    expect(payload.reminders.length).toBeGreaterThanOrEqual(3);
    expect(payload.reminders.every((reminder) => reminder.workItemId > 0)).toBe(true);
    const exportedSeries = payload.recurringSeries[0]!;
    expect(payload.workItems.some((item) => item.recurrenceSeriesId === exportedSeries.id)).toBe(
      true,
    );
    expect(JSON.stringify(payload)).not.toContain(inviteToken);
    expect(JSON.stringify(payload)).not.toContain("inviteTokenHash");
  });
});
