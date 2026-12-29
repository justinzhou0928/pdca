import { randomUUID } from "node:crypto";
import type { WorkItem } from "@pdca/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase } from "../../test/database.js";
import { jsonRequest, seedTestUser, testApp } from "../../test/app.js";
import { materializeRecurringTasks } from "../calendar/recurrence-service.js";

type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;

describe("recurring series editing and stopping", () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase();
  });

  afterAll(async () => {
    await db.cleanup();
  });

  beforeEach(async () => {
    await db.reset();
  });

  it("updates only future unfinished occurrences and can stop the series", async () => {
    const user = await seedTestUser(db.pool, `series-${randomUUID()}@example.test`);
    const app = await testApp(db.pool, user);
    const projectResponse = await app.request(
      jsonRequest("/api/projects", "POST", { name: "Recurring project" }),
    );
    expect(projectResponse.status).toBe(201);

    const createdResponse = await app.request(
      jsonRequest("/api/work-items", "POST", {
        title: "Daily stand-up note",
        dueAt: Date.now() + 60 * 60 * 1000,
        allDay: false,
        reminderOffsetsMinutes: [0],
        recurrence: { freq: "DAILY" },
      }),
    );
    expect(createdResponse.status).toBe(201);
    const first = (await createdResponse.json()) as WorkItem;
    const seriesId = first.recurrenceSeriesId!;
    expect(seriesId).toBeTruthy();

    const detailResponse = await app.request(
      `http://127.0.0.1:3000/api/recurring-series/${seriesId}`,
    );
    expect(detailResponse.status).toBe(200);
    expect(((await detailResponse.json()) as { title: string }).title).toBe("Daily stand-up note");

    const updateResponse = await app.request(
      jsonRequest(`/api/recurring-series/${seriesId}`, "PATCH", {
        title: "Weekly ops note",
        description: "Updated for future occurrences",
        reminderOffsetsMinutes: [60],
      }),
    );
    expect(updateResponse.status).toBe(200);
    const updateBody = (await updateResponse.json()) as { updatedCount: number };
    expect(updateBody.updatedCount).toBeGreaterThan(0);

    const items = (await (
      await app.request("http://127.0.0.1:3000/api/work-items")
    ).json()) as WorkItem[];
    const future = items.filter(
      (item) => item.occurrenceAt !== null && item.occurrenceAt > Date.now(),
    );
    expect(future.length).toBeGreaterThan(0);
    expect(future.every((item) => item.title === "Weekly ops note")).toBe(true);
    expect(future.every((item) => item.reminderOffsetsMinutes.includes(60))).toBe(true);

    const stopResponse = await app.request(
      jsonRequest(`/api/recurring-series/${seriesId}/stop`, "POST"),
    );
    expect(stopResponse.status).toBe(200);
    const stopBody = (await stopResponse.json()) as { cancelledCount: number; active: boolean };
    expect(stopBody.active).toBe(false);
    expect(stopBody.cancelledCount).toBeGreaterThan(0);

    const afterStop = (await (
      await app.request("http://127.0.0.1:3000/api/work-items")
    ).json()) as WorkItem[];
    expect(afterStop.every((item) => item.status === "cancelled")).toBe(true);
    const countAfterStop = afterStop.length;
    await materializeRecurringTasks(db.pool);
    const afterMaterialize = (await (
      await app.request("http://127.0.0.1:3000/api/work-items")
    ).json()) as WorkItem[];
    expect(afterMaterialize.length).toBe(countAfterStop);
  });
});
