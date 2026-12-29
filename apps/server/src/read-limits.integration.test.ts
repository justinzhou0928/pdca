import { randomUUID } from "node:crypto";
import type { Hono } from "hono";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AppEnv } from "./infra/http.js";
import { createTestDatabase } from "./test/database.js";
import { jsonRequest, seedTestUser, testApp } from "./test/app.js";

type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;

let db: TestDatabase;

async function setup(): Promise<{
  app: Hono<AppEnv>;
  projectId: string;
  objectiveId: number;
  userId: string;
}> {
  const user = await seedTestUser(db.pool, `limits-${randomUUID()}@example.test`);
  const app = await testApp(db.pool, user);
  const projectResponse = await app.request(
    jsonRequest("/api/projects", "POST", { name: "上限项目" }),
  );
  expect(projectResponse.status).toBe(201);
  const projectId = ((await projectResponse.json()) as { id: string }).id;
  const objectiveResponse = await app.request(
    jsonRequest(
      "/api/objectives",
      "POST",
      { title: "上限目标", successCriteria: "响应受控" },
      { "x-project-id": projectId },
    ),
  );
  expect(objectiveResponse.status).toBe(201);
  return {
    app,
    projectId,
    objectiveId: ((await objectiveResponse.json()) as { id: number }).id,
    userId: user.id,
  };
}

describe("read path upper bounds", () => {
  beforeAll(async () => {
    db = await createTestDatabase();
  });

  afterAll(async () => {
    await db.cleanup();
  });

  it("caps timeline, check-in history and objectives while keeping the newest rows", async () => {
    const { app, projectId, objectiveId, userId } = await setup();
    const headers = { "x-project-id": projectId };
    await db.pool.exclusive(async () => {
      await db.pool.query(
        `insert into app.comments (project_id, objective_id, author_id, body, created_at, updated_at)
         select $1, $2, $3, 'comment-' || g, now() - (g || ' minutes')::interval, now()
           from generate_series(1, 505) g`,
        [projectId, objectiveId, userId],
      );
      await db.pool.query(
        `insert into app.activities (project_id, objective_id, actor_id, kind, data, created_at)
         select $1, $2, $3, 'objective.updated', '{}'::jsonb, now() - (g || ' minutes')::interval
           from generate_series(1, 505) g`,
        [projectId, objectiveId, userId],
      );
      await db.pool.query(
        `insert into app.check_ins (project_id, objective_id, status, result, decision, created_at)
         select $1, $2, 'on_track', 'check-' || g, 'continue', now() - (g || ' minutes')::interval
           from generate_series(1, 205) g`,
        [projectId, objectiveId],
      );
      await db.pool.query(
        `insert into app.objectives (project_id, title, success_criteria, owner_id, created_at, updated_at)
         select $1, 'extra-' || g, 'capped', $2, now() - (g || ' minutes')::interval, now()
           from generate_series(1, 501) g`,
        [projectId, userId],
      );
      await db.pool.query(
        "update app.objectives set next_check_at = now() - interval '1 hour' where project_id = $1",
        [projectId],
      );
    });

    const timelineResponse = await app.request(
      jsonRequest(`/api/objectives/${objectiveId}/activity`, "GET", undefined, headers),
    );
    expect(timelineResponse.status).toBe(200);
    const timeline = (await timelineResponse.json()) as {
      comments: Array<{ body: string }>;
      activities: Array<{ kind: string }>;
    };
    expect(timeline.comments).toHaveLength(500);
    expect(timeline.activities).toHaveLength(500);
    expect(timeline.comments[0]?.body).toBe("comment-1");

    const checkInResponse = await app.request(
      jsonRequest(`/api/objectives/${objectiveId}/check-ins`, "GET", undefined, headers),
    );
    expect(checkInResponse.status).toBe(200);
    const checkIns = (await checkInResponse.json()) as Array<{ result: string }>;
    expect(checkIns).toHaveLength(200);
    expect(checkIns[0]?.result).toBe("check-1");

    const objectivesResponse = await app.request(
      jsonRequest("/api/objectives", "GET", undefined, headers),
    );
    expect(objectivesResponse.status).toBe(200);
    const objectives = (await objectivesResponse.json()) as Array<{ title: string }>;
    expect(objectives).toHaveLength(500);
    expect(objectives.some((objective) => objective.title === "extra-501")).toBe(true);

    const now = Date.now();
    const calendarResponse = await app.request(
      jsonRequest(
        `/api/calendar?from=${now - 7_200_000}&to=${now + 86_400_000}&scope=all`,
        "GET",
        undefined,
        headers,
      ),
    );
    expect(calendarResponse.status).toBe(200);
    const calendar = (await calendarResponse.json()) as {
      events: Array<{ kind: string; title: string }>;
    };
    expect(calendar.events.filter((event) => event.kind === "checkin")).toHaveLength(502);

    const weeklyResponse = await app.request(
      jsonRequest("/api/dashboard/weekly", "GET", undefined, headers),
    );
    expect(weeklyResponse.status).toBe(200);
    const weekly = (await weeklyResponse.json()) as {
      pendingCheckIns: Array<{ title: string }>;
    };
    expect(weekly.pendingCheckIns).toHaveLength(502);
  });
});
