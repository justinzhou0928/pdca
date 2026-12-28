import { randomUUID } from "node:crypto";
import type { Hono } from "hono";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { AppEnv } from "../../infra/http.js";
import { createTestDatabase } from "../../test/database.js";
import { jsonRequest, seedTestUser, testApp } from "../../test/app.js";

type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;
let db: TestDatabase;

async function setup(): Promise<{ ownerId: string; app: Hono<AppEnv>; projectId: string }> {
  const user = await seedTestUser(db.pool, `dashboard-${randomUUID()}@example.test`);
  const app = await testApp(db.pool, user);
  const response = await app.request(jsonRequest("/api/projects", "POST", { name: "看板项目" }));
  expect(response.status).toBe(201);
  return {
    ownerId: user.id,
    app,
    projectId: ((await response.json()) as { id: string }).id,
  };
}

describe("objectives, comments, dashboards and platform admin", () => {
  beforeAll(async () => {
    db = await createTestDatabase();
  });

  afterAll(async () => {
    await db.cleanup();
  });

  beforeEach(async () => {
    await db.reset();
  });

  it("exercises objective updates, comments/activity, tasks, follow-ups and weekly dashboards", async () => {
    const { app } = await setup();
    const objectiveResponse = await app.request(
      jsonRequest("/api/objectives", "POST", {
        title: "初始目标",
        successCriteria: "有可验证结果",
      }),
    );
    expect(objectiveResponse.status).toBe(201);
    const objectiveId = ((await objectiveResponse.json()) as { id: number }).id;

    const updated = await app.request(
      jsonRequest(`/api/objectives/${objectiveId}`, "PATCH", {
        description: "更新后的目标说明",
        checkinCadenceDays: 3,
      }),
    );
    expect(updated.status).toBe(200);
    const listed = await app.request("http://127.0.0.1:3000/api/objectives?q=初始&status=active");
    expect(listed.status).toBe(200);
    expect(
      ((await listed.json()) as Array<{ id: number }>).some((item) => item.id === objectiveId),
    ).toBe(true);

    const now = Date.now();
    const taskResponse = await app.request(
      jsonRequest(`/api/objectives/${objectiveId}/work-items`, "POST", {
        title: "即将到期任务",
        dueAt: now + 86_400_000,
        status: "todo",
      }),
    );
    expect(taskResponse.status).toBe(201);
    const taskId = ((await taskResponse.json()) as { id: number }).id;
    const secondTask = await app.request(
      jsonRequest(`/api/objectives/${objectiveId}/work-items`, "POST", {
        title: "正在推进的任务",
        status: "doing",
      }),
    );
    expect(secondTask.status).toBe(201);

    const comment = await app.request(
      jsonRequest(`/api/objectives/${objectiveId}/comments`, "POST", {
        body: "这是人工评论，不是系统事件",
      }),
    );
    expect(comment.status).toBe(201);
    const activity = await app.request(
      `http://127.0.0.1:3000/api/objectives/${objectiveId}/activity`,
    );
    expect(activity.status).toBe(200);
    const timeline = (await activity.json()) as {
      comments: Array<{ body: string }>;
      activities: Array<{ kind: string }>;
    };
    expect(timeline.comments[0]?.body).toContain("人工评论");
    expect(timeline.activities.some((item) => item.kind === "comment.created")).toBe(true);
    expect(timeline.activities.some((item) => item.kind === "objective.updated")).toBe(true);

    const worklog = await app.request(
      jsonRequest(`/api/work-items/${taskId}/worklogs`, "POST", {
        minutes: 45,
        note: "访谈准备",
      }),
    );
    expect(worklog.status).toBe(201);
    expect((await app.request(`http://127.0.0.1:3000/api/work-items/${taskId}`)).status).toBe(200);

    const followUp = await app.request(
      jsonRequest(`/api/objectives/${objectiveId}/check-ins`, "POST", {
        clientRequestId: randomUUID(),
        status: "on_track",
        result: "阶段结果",
        decision: "continue",
        nextStep: "生成下一步任务",
        createFollowUp: true,
      }),
    );
    expect(followUp.status).toBe(201);
    expect(((await followUp.json()) as { followUp: { title: string } }).followUp.title).toContain(
      "生成下一步任务",
    );

    const today = await app.request("http://127.0.0.1:3000/api/dashboard/today");
    expect(today.status).toBe(200);
    const todayPayload = (await today.json()) as {
      workItems: Array<{ id: number }>;
      checkIns: Array<{ id: number }>;
    };
    expect(todayPayload.workItems.length).toBeGreaterThanOrEqual(2);
    expect(todayPayload.checkIns.some((item) => item.id === objectiveId)).toBe(true);

    const weekly = await app.request("http://127.0.0.1:3000/api/dashboard/weekly");
    expect(weekly.status).toBe(200);
    const weeklyPayload = (await weekly.json()) as {
      week: string;
      completedCheckIns: unknown[];
      followUps: unknown[];
    };
    expect(weeklyPayload.week).toMatch(/^\d{4}-W\d{2}$/);
    expect(weeklyPayload.completedCheckIns.length).toBe(1);
    expect(weeklyPayload.followUps.length).toBe(1);
    expect((await app.request("http://127.0.0.1:3000/api/dashboard/weekly?week=bad")).status).toBe(
      400,
    );
  });

  it("allows platform admins to inspect, archive and restore projects while rejecting normal users", async () => {
    const { app: ownerApp, projectId } = await setup();
    const admin = await seedTestUser(db.pool, `admin-${randomUUID()}@example.test`, "admin");
    const adminApp = await testApp(db.pool, admin);
    expect((await adminApp.request("http://127.0.0.1:3000/api/admin/overview")).status).toBe(200);
    expect((await ownerApp.request("http://127.0.0.1:3000/api/admin/overview")).status).toBe(403);
    expect((await adminApp.request("http://127.0.0.1:3000/api/admin/users")).status).toBe(200);
    expect((await adminApp.request("http://127.0.0.1:3000/api/admin/projects")).status).toBe(200);

    const archive = await adminApp.request(
      new Request(`http://127.0.0.1:3000/api/admin/projects/${projectId}/archive`, {
        method: "POST",
        headers: { origin: "http://127.0.0.1:3000" },
      }),
    );
    expect(archive.status).toBe(200);
    const afterArchive = (await (
      await ownerApp.request("http://127.0.0.1:3000/api/projects")
    ).json()) as unknown[];
    expect(afterArchive).toHaveLength(0);
    const restore = await adminApp.request(
      new Request(`http://127.0.0.1:3000/api/admin/projects/${projectId}/restore`, {
        method: "POST",
        headers: { origin: "http://127.0.0.1:3000" },
      }),
    );
    expect(restore.status).toBe(200);
    const audit = (await (
      await adminApp.request("http://127.0.0.1:3000/api/admin/audit")
    ).json()) as Array<{ action: string }>;
    expect(audit.map((entry) => entry.action)).toEqual(
      expect.arrayContaining(["project.archive", "project.restore"]),
    );
  });

  it("requires the invited target account to accept an ownership transfer", async () => {
    const { app: ownerApp, projectId } = await setup();
    const target = await seedTestUser(db.pool, `transfer-target-${randomUUID()}@example.test`);
    const intruder = await seedTestUser(db.pool, `transfer-intruder-${randomUUID()}@example.test`);
    const admin = await seedTestUser(
      db.pool,
      `transfer-admin-${randomUUID()}@example.test`,
      "admin",
    );
    const adminApp = await testApp(db.pool, admin);
    const targetApp = await testApp(db.pool, target);
    const intruderApp = await testApp(db.pool, intruder);

    const requested = await adminApp.request(
      jsonRequest(`/api/admin/projects/${projectId}/transfer-request`, "POST", {
        userId: target.id,
      }),
    );
    expect(requested.status).toBe(201);
    const invitation = (await requested.json()) as { token: string };
    const stillOwnedByOldOwner = (await (
      await ownerApp.request("http://127.0.0.1:3000/api/projects")
    ).json()) as Array<{ id: string; role: string }>;
    expect(stillOwnedByOldOwner).toContainEqual(
      expect.objectContaining({ id: projectId, role: "owner" }),
    );

    const wrongUser = await intruderApp.request(
      jsonRequest("/api/transfers/accept", "POST", { token: invitation.token }),
    );
    expect(wrongUser.status).toBe(403);
    const accepted = await targetApp.request(
      jsonRequest("/api/transfers/accept", "POST", { token: invitation.token }),
    );
    expect(accepted.status).toBe(200);
    expect(await accepted.json()).toEqual({ projectId });
    const replay = await targetApp.request(
      jsonRequest("/api/transfers/accept", "POST", { token: invitation.token }),
    );
    expect(replay.status).toBe(404);

    const targetProjects = (await (
      await targetApp.request("http://127.0.0.1:3000/api/projects")
    ).json()) as Array<{ id: string; role: string; ownerId: string }>;
    expect(targetProjects).toContainEqual(
      expect.objectContaining({ id: projectId, role: "owner", ownerId: target.id }),
    );
    const oldOwnerProjects = (await (
      await ownerApp.request("http://127.0.0.1:3000/api/projects")
    ).json()) as Array<{ id: string; role: string }>;
    expect(oldOwnerProjects).toContainEqual(
      expect.objectContaining({ id: projectId, role: "editor" }),
    );
  });
});
