import { randomUUID } from "node:crypto";
import type { Hono } from "hono";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { AppEnv, SessionUser } from "../../infra/http.js";
import { createTestDatabase } from "../../test/database.js";
import { jsonRequest, seedTestUser, testApp } from "../../test/app.js";

type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;
let db: TestDatabase;

async function setup(): Promise<{ user: SessionUser; app: Hono<AppEnv>; projectId: string }> {
  const user = await seedTestUser(db.pool, `priority-${randomUUID()}@example.test`);
  const app = await testApp(db.pool, user);
  const response = await app.request(jsonRequest("/api/projects", "POST", { name: "优先级项目" }));
  expect(response.status).toBe(201);
  return { user, app, projectId: ((await response.json()) as { id: string }).id };
}

async function createObjective(
  app: Hono<AppEnv>,
  body: Record<string, unknown>,
): Promise<{ id: number; priority: string }> {
  const response = await app.request(
    jsonRequest("/api/objectives", "POST", {
      successCriteria: "留下可验证的证据",
      ...body,
    }),
  );
  expect(response.status).toBe(201);
  return (await response.json()) as { id: number; priority: string };
}

describe("objective priority", () => {
  beforeAll(async () => {
    db = await createTestDatabase();
  });

  afterAll(async () => {
    await db.cleanup();
  });

  beforeEach(async () => {
    await db.reset();
  });

  it("defaults to p2, accepts an explicit priority and can be updated", async () => {
    const { app } = await setup();
    const plain = await createObjective(app, { title: "默认优先级" });
    expect(plain.priority).toBe("p2");

    const high = await createObjective(app, { title: "高优目标", priority: "p1" });
    expect(high.priority).toBe("p1");

    const patched = await app.request(
      jsonRequest(`/api/objectives/${high.id}`, "PATCH", { priority: "p3" }),
    );
    expect(patched.status).toBe(200);
    expect(((await patched.json()) as { priority: string }).priority).toBe("p3");
  });

  it("lists active objectives by priority before recency", async () => {
    const { app } = await setup();
    await createObjective(app, { title: "低优目标", priority: "p3" });
    await createObjective(app, { title: "高优目标", priority: "p1" });
    await createObjective(app, { title: "中优目标", priority: "p2" });

    const listed = await app.request("http://127.0.0.1:3000/api/objectives");
    expect(listed.status).toBe(200);
    const rows = (await listed.json()) as Array<{ title: string }>;
    expect(rows.map((row) => row.title)).toEqual(["高优目标", "中优目标", "低优目标"]);
  });

  it("rejects unknown priority values", async () => {
    const { app } = await setup();
    const response = await app.request(
      jsonRequest("/api/objectives", "POST", {
        title: "非法优先级",
        successCriteria: "不适用",
        priority: "p9",
      }),
    );
    expect(response.status).toBe(400);
  });
});
