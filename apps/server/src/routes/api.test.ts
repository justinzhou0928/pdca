import { describe, expect, it } from "vitest";
import dayjs from "dayjs";
import type {
  Action,
  ActionWithSource,
  ApiErrorPayload,
  ClosureSummary,
  ExportPayload,
  Item,
  ItemDetail,
  Log,
  PageResult,
  PlanMutationResult,
  PlanNode,
  SubmitReviewResult,
  TodayDashboard,
  WeeklyDashboard,
} from "@pdca/shared";
import { createTestContext, managePoolLifecycle, requestJson } from "../test/helpers.js";
import { reviews } from "../db/pg/schema.js";

managePoolLifecycle();

describe("API：认证与项目", () => {
  it("GET /api/health 免登录返回 200", async () => {
    const { app } = await createTestContext();
    const res = await app.request("/api/health");

    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string };
    expect(body.status).toBe("ok");
  });

  it("未登录访问业务 API 返回 401", async () => {
    const { app } = await createTestContext({ session: null });
    const res = await requestJson<ApiErrorPayload>(app, "/api/items");

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("登录但没有项目返回 403", async () => {
    const { app } = await createTestContext({ withProject: false });
    const res = await requestJson<ApiErrorPayload>(app, "/api/items");

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("NO_PROJECT");
  });
});

describe("API：项目共享", () => {
  it("共享项目可指定成员访问，移除后权限立即失效", async () => {
    const owner = await createTestContext();
    const guest = await createTestContext();

    const created = await requestJson<{ id: string; visibility: string }>(owner.app, "/api/projects", {
      method: "POST",
      body: { name: "共享项目" },
    });
    expect(created.status).toBe(201);
    const projectId = created.body.id;

    const invited = await requestJson<{ id: string; email: string }>(owner.app, `/api/projects/${projectId}/members`, {
      method: "POST",
      body: { email: guest.user.email, role: "editor" },
    });
    expect(invited.status).toBe(201);

    const guestProjects = await requestJson<Array<{ id: string }>>(guest.app, "/api/projects");
    expect(guestProjects.body.map((item) => item.id)).toContain(projectId);

    const item = await requestJson<Item>(guest.app, "/api/items", {
      method: "POST",
      projectId,
      body: { title: "共享项目里的事项" },
    });
    expect(item.status).toBe(201);

    const ownerItems = await requestJson<PageResult<Item>>(owner.app, "/api/items", { projectId });
    expect(ownerItems.body.items.map((row) => row.id)).toContain(item.body.id);

    await requestJson(owner.app, `/api/projects/${projectId}/members/${invited.body.id}`, { method: "DELETE" });
    const denied = await requestJson<ApiErrorPayload>(guest.app, "/api/items", { projectId });
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe("NO_PROJECT");
  });

  it("执行记录、检查和改进项都记录操作者", async () => {
    const owner = await createTestContext();
    const guest = await createTestContext();

    await requestJson(owner.app, `/api/projects/${owner.projectId}/members`, {
      method: "POST",
      body: { email: guest.user.email, role: "editor" },
    });
    const item = await requestJson<Item>(owner.app, "/api/items", {
      method: "POST",
      projectId: owner.projectId,
      body: { title: "记录操作者" },
    });
    await requestJson(owner.app, `/api/items/${item.body.id}/start`, {
      method: "POST",
      projectId: owner.projectId,
    });

    const log = await requestJson<Log>(guest.app, `/api/items/${item.body.id}/logs`, {
      method: "POST",
      projectId: owner.projectId,
      body: { content: "成员完成一段执行", minutes: 15 },
    });
    expect(log.body.createdBy?.email).toBe(guest.user.email);
    const editedLog = await requestJson<Log>(guest.app, `/api/items/${item.body.id}/logs/${log.body.id}`, {
      method: "PATCH",
      projectId: owner.projectId,
      body: { content: "成员修订执行记录" },
    });
    expect(editedLog.body.updatedBy?.email).toBe(guest.user.email);

    const review = await requestJson<SubmitReviewResult>(
      guest.app,
      `/api/items/${item.body.id}/reviews`,
      {
        method: "POST",
        projectId: owner.projectId,
        body: { achieved: true, evidence: "结果已验证", nextAction: "沉淀为经验" },
      },
    );
    expect(review.status).toBe(201);
    expect(review.body.review.createdBy?.email).toBe(guest.user.email);
    expect(review.body.action?.createdBy?.email).toBe(guest.user.email);

    const detail = await requestJson<ItemDetail>(owner.app, `/api/items/${item.body.id}`, {
      projectId: owner.projectId,
    });
    expect(detail.body.logs[0]?.createdBy?.email).toBe(guest.user.email);
    expect(detail.body.reviews[0]?.createdBy?.email).toBe(guest.user.email);
    expect(detail.body.actions[0]?.createdBy?.email).toBe(guest.user.email);
  });
});

describe("API：事项纵向切片", () => {
  it("创建事项后出现在 Today 的今日到期", async () => {
    const { app } = await createTestContext();
    const dueAt = dayjs().hour(18).minute(0).second(0).valueOf();

    const created = await requestJson<Item>(app, "/api/items", {
      method: "POST",
      body: { title: "整理周会纪要", goal: "输出 3 条决议", dueAt, tags: ["工作"] },
    });

    expect(created.status).toBe(201);
    expect(created.body.status).toBe("plan");

    const dashboard = await requestJson<TodayDashboard>(app, "/api/dashboard/today");
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.dueToday.map((item) => item.id)).toContain(created.body.id);
    expect(dashboard.body.counts.dueToday).toBe(1);

    // 开始执行后不再占用「今日到期」，改由「执行中」承载
    await requestJson<Item>(app, `/api/items/${created.body.id}/start`, { method: "POST" });
    const afterStart = await requestJson<TodayDashboard>(app, "/api/dashboard/today");
    expect(afterStart.body.dueToday.map((item) => item.id)).not.toContain(created.body.id);
    expect(afterStart.body.doing.map((item) => item.id)).toContain(created.body.id);
  });

  it("空查询参数按未传处理", async () => {
    const { app } = await createTestContext();
    const res = await requestJson<PageResult<Item>>(
      app,
      "/api/items?status=&tag=&includeArchived=",
    );
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([]);
    expect(res.body.nextCursor).toBeNull();
  });

  it("执行中的过期事项只出现在执行中", async () => {
    const { app } = await createTestContext();
    const created = await requestJson<Item>(app, "/api/items", {
      method: "POST",
      body: { title: "过期但还在做", dueAt: dayjs().subtract(1, "day").valueOf() },
    });
    await requestJson<Item>(app, `/api/items/${created.body.id}/start`, { method: "POST" });

    const dashboard = await requestJson<TodayDashboard>(app, "/api/dashboard/today");

    expect(dashboard.body.overdue.map((item) => item.id)).not.toContain(created.body.id);
    expect(dashboard.body.doing.map((item) => item.id)).toContain(created.body.id);
  });

  it("标题为空返回 400", async () => {
    const { app } = await createTestContext();
    const res = await requestJson<ApiErrorPayload>(app, "/api/items", {
      method: "POST",
      body: { title: "   " },
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("开始执行、写日志、检查达成后事项完成", async () => {
    const t = await createTestContext();
    const created = await requestJson<Item>(t.app, "/api/items", {
      method: "POST",
      body: { title: "完成供应商比价" },
    });
    const id = created.body.id;

    const started = await requestJson<Item>(t.app, `/api/items/${id}/start`, { method: "POST" });
    expect(started.status).toBe(200);
    expect(started.body.status).toBe("doing");

    const logged = await requestJson<Log>(t.app, `/api/items/${id}/logs`, {
      method: "POST",
      body: { content: "询价 3 家", minutes: 45 },
    });
    expect(logged.status).toBe(201);
    expect(logged.body.minutes).toBe(45);

    const logs = await requestJson<Log[]>(t.app, `/api/items/${id}/logs`);
    expect(logs.status).toBe(200);
    expect(logs.body).toHaveLength(1);

    const reviewed = await requestJson<{ item: Item }>(t.app, `/api/items/${id}/reviews`, {
      method: "POST",
      body: { achieved: true, evidence: "已完成并验证", nextAction: "把比价模板固化" },
    });
    expect(reviewed.status).toBe(201);
    expect(reviewed.body.item.status).toBe("done");

    const detail = await requestJson<ItemDetail>(t.app, `/api/items/${id}`);
    expect(detail.body.logs).toHaveLength(1);
    expect(detail.body.reviews).toHaveLength(1);
    // 达成时也可以沉淀经验/下一步，生成改进项
    expect(detail.body.actions).toHaveLength(1);
    expect(detail.body.actions[0]?.content).toBe("把比价模板固化");

    // 数据库落库校验（本项目 RLS 视角）
    const rows = await t.inProject((db) => db.select().from(reviews));
    expect(rows).toHaveLength(1);
  });

  it("达成必须填写实际结果，缺失不推进状态", async () => {
    const { app } = await createTestContext();
    const created = await requestJson<Item>(app, "/api/items", {
      method: "POST",
      body: { title: "必须确认" },
    });
    await requestJson<Item>(app, `/api/items/${created.body.id}/start`, { method: "POST" });

    const missing = await requestJson<ApiErrorPayload>(
      app,
      `/api/items/${created.body.id}/reviews`,
      { method: "POST", body: { achieved: true } },
    );
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe("VALIDATION_ERROR");

    const done = await requestJson<SubmitReviewResult>(
      app,
      `/api/items/${created.body.id}/reviews`,
      { method: "POST", body: { achieved: true, evidence: "3 家报价已比完，推荐 A" } },
    );
    expect(done.status).toBe(201);
    expect(done.body.item.status).toBe("done");
    expect(done.body.review.evidence).toBe("3 家报价已比完，推荐 A");
  });

  it("未达成但未填实际结果返回 400", async () => {
    const { app } = await createTestContext();
    const created = await requestJson<Item>(app, "/api/items", {
      method: "POST",
      body: { title: "跑通压测脚本" },
    });
    await requestJson<Item>(app, `/api/items/${created.body.id}/start`, { method: "POST" });

    const res = await requestJson<ApiErrorPayload>(
      app,
      `/api/items/${created.body.id}/reviews`,
      {
        method: "POST",
        body: { achieved: false },
      },
    );

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("归档事项写日志返回 409", async () => {
    const { app } = await createTestContext();
    const created = await requestJson<Item>(app, "/api/items", {
      method: "POST",
      body: { title: "过期需求" },
    });
    const id = created.body.id;

    const archived = await requestJson<Item>(app, `/api/items/${id}/archive`, { method: "POST" });
    expect(archived.status).toBe(200);

    const res = await requestJson<ApiErrorPayload>(app, `/api/items/${id}/logs`, {
      method: "POST",
      body: { content: "补一条记录" },
    });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("ARCHIVED_ITEM");
  });

  it("执行记录可指定过去时间，未来时间返回 400", async () => {
    const { app } = await createTestContext();
    const created = await requestJson<Item>(app, "/api/items", {
      method: "POST",
      body: { title: "补记执行" },
    });
    const id = created.body.id;
    await requestJson<Item>(app, `/api/items/${id}/start`, { method: "POST" });

    const past = Date.now() - 24 * 60 * 60 * 1000;
    const ok = await requestJson<Log>(app, `/api/items/${id}/logs`, {
      method: "POST",
      body: { content: "昨天做的", createdAt: past },
    });
    expect(ok.status).toBe(201);
    expect(ok.body.createdAt).toBe(past);

    const future = await requestJson<ApiErrorPayload>(app, `/api/items/${id}/logs`, {
      method: "POST",
      body: { content: "明天做的事", createdAt: Date.now() + 60 * 60 * 1000 },
    });
    expect(future.status).toBe(400);
    expect(future.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("执行记录可以编辑与删除", async () => {
    const { app } = await createTestContext();
    const created = await requestJson<Item>(app, "/api/items", {
      method: "POST",
      body: { title: "记录可编辑" },
    });
    const id = created.body.id;
    await requestJson<Item>(app, `/api/items/${id}/start`, { method: "POST" });

    const log = await requestJson<Log>(app, `/api/items/${id}/logs`, {
      method: "POST",
      body: { content: "初稿", minutes: 10 },
    });
    const logId = log.body.id;

    const patched = await requestJson<Log>(app, `/api/items/${id}/logs/${logId}`, {
      method: "PATCH",
      body: { content: "定稿", minutes: 25 },
    });
    expect(patched.status).toBe(200);
    expect(patched.body.content).toBe("定稿");
    expect(patched.body.minutes).toBe(25);

    const removed = await requestJson<{ id: number }>(app, `/api/items/${id}/logs/${logId}`, {
      method: "DELETE",
    });
    expect(removed.status).toBe(200);
    expect(removed.body.id).toBe(logId);

    const logs = await requestJson<Log[]>(app, `/api/items/${id}/logs`);
    expect(logs.body).toHaveLength(0);

    const missing = await requestJson<ApiErrorPayload>(app, `/api/items/${id}/logs/${logId}`, {
      method: "DELETE",
    });
    expect(missing.status).toBe(404);
  });

  it("列表支持优先级、标签筛选与截止/优先级排序", async () => {
    const { app } = await createTestContext();
    const day = 24 * 60 * 60 * 1000;
    const create = (title: string, priority: 1 | 2 | 3, dueAt: number | null, tags: string[]) =>
      requestJson<Item>(app, "/api/items", {
        method: "POST",
        body: { title, priority, dueAt, tags },
      });

    const late = await create("排序-后到期", 2, Date.now() + 2 * day, ["alpha"]);
    const soon = await create("排序-先到期", 1, Date.now() + day, ["beta"]);
    const noDue = await create("排序-无截止", 3, null, ["alpha"]);

    const byDue = await requestJson<PageResult<Item>>(
      app,
      "/api/items?sort=due&limit=2&archived=include",
    );
    expect(byDue.status).toBe(200);
    expect(byDue.body.items.map((item) => item.id)).toEqual([soon.body.id, late.body.id]);
    expect(byDue.body.nextCursor).not.toBeNull();

    const byDueNext = await requestJson<PageResult<Item>>(
      app,
      `/api/items?sort=due&limit=2&archived=include&cursor=${encodeURIComponent(byDue.body.nextCursor ?? "")}`,
    );
    expect(byDueNext.body.items.map((item) => item.id)).toEqual([noDue.body.id]);

    const byPriority = await requestJson<PageResult<Item>>(
      app,
      "/api/items?sort=priority&limit=1&archived=include",
    );
    expect(byPriority.body.items.map((item) => item.id)).toEqual([soon.body.id]);
    const byPriorityNext = await requestJson<PageResult<Item>>(
      app,
      `/api/items?sort=priority&limit=1&archived=include&cursor=${encodeURIComponent(byPriority.body.nextCursor ?? "")}`,
    );
    expect(byPriorityNext.body.items.map((item) => item.id)).toEqual([late.body.id]);

    const high = await requestJson<PageResult<Item>>(app, "/api/items?priority=1");
    expect(high.body.items.map((item) => item.id)).toEqual([soon.body.id]);

    const tagged = await requestJson<PageResult<Item>>(app, "/api/items?tag=alpha");
    expect(tagged.body.items.map((item) => item.id).sort((a, b) => a - b)).toEqual(
      [late.body.id, noDue.body.id].sort((a, b) => a - b),
    );

    const badCursor = await requestJson<ApiErrorPayload>(app, "/api/items?sort=due&cursor=bad");
    expect(badCursor.status).toBe(400);
    expect(badCursor.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("不存在的 ID 返回 404", async () => {
    const { app } = await createTestContext();
    const res = await requestJson<ApiErrorPayload>(app, "/api/items/99999999");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("闭环摘要返回本周待检查项", async () => {
    const { app } = await createTestContext();
    const created = await requestJson<Item>(app, "/api/items", {
      method: "POST",
      body: { title: "只开始不记录" },
    });
    await requestJson<Item>(app, `/api/items/${created.body.id}/start`, { method: "POST" });

    const res = await requestJson<ClosureSummary>(app, "/api/dashboard/closure");

    expect(res.status).toBe(200);
    expect(res.body.week.planned).toBe(1);
    expect(res.body.week.logs).toBe(0);
    expect(res.body.needsCloseCount).toBe(1);
    expect(res.body.needsClose[0]?.reasons).toContain("noLog");
    expect(res.body.openActionCount).toBe(0);
  });

  it("周检查接口返回本周统计与明细", async () => {
    const { app } = await createTestContext();
    const created = await requestJson<Item>(app, "/api/items", {
      method: "POST",
      body: { title: "周检查样例" },
    });
    await requestJson<Item>(app, `/api/items/${created.body.id}/start`, { method: "POST" });
    await requestJson<{ action: Action }>(app, `/api/items/${created.body.id}/reviews`, {
      method: "POST",
      body: { achieved: true, evidence: "已完成并验证" },
    });

    const weekly = await requestJson<WeeklyDashboard>(app, "/api/dashboard/weekly");

    expect(weekly.status).toBe(200);
    expect(weekly.body.counts.planned).toBe(1);
    expect(weekly.body.counts.reviews).toBe(1);
    expect(weekly.body.counts.achieved).toBe(1);
    expect(weekly.body.reviews[0]?.item.id).toBe(created.body.id);
    expect(weekly.body.week).toMatch(/^\d{4}-W\d{2}$/);
  });

  it("周检查接口拒绝非法 week", async () => {
    const { app } = await createTestContext();
    const res = await requestJson<ApiErrorPayload>(app, "/api/dashboard/weekly?week=2026-99");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("改进项池可一键转为新事项，且只能转一次", async () => {
    const { app } = await createTestContext();
    const created = await requestJson<Item>(app, "/api/items", {
      method: "POST",
      body: { title: "检查来源事项" },
    });
    await requestJson<Item>(app, `/api/items/${created.body.id}/start`, { method: "POST" });
    await requestJson<{ action: Action }>(app, `/api/items/${created.body.id}/reviews`, {
      method: "POST",
      body: {
        achieved: false,
        evidence: "排期冲突",
        nextAction: "提前锁定会议室",
      },
    });

    const open = await requestJson<PageResult<ActionWithSource>>(app, "/api/actions");
    expect(open.status).toBe(200);
    expect(open.body.items).toHaveLength(1);
    expect(open.body.items[0]?.itemTitle).toBe("检查来源事项");

    const converted = await requestJson<{ action: Action; item: Item }>(
      app,
      `/api/actions/${open.body.items[0]?.id}/convert`,
      { method: "POST" },
    );
    expect(converted.status).toBe(201);
    expect(converted.body.item.status).toBe("plan");
    expect(converted.body.item.title).toBe("提前锁定会议室");

    const again = await requestJson<ApiErrorPayload>(
      app,
      `/api/actions/${open.body.items[0]?.id}/convert`,
      { method: "POST" },
    );
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("ACTION_ALREADY_CONVERTED");

    const convertedList = await requestJson<PageResult<ActionWithSource>>(
      app,
      "/api/actions?filter=converted",
    );
    expect(convertedList.body.items).toHaveLength(1);
  });

  it("归档后可以恢复", async () => {
    const { app } = await createTestContext();
    const created = await requestJson<Item>(app, "/api/items", {
      method: "POST",
      body: { title: "可以恢复" },
    });
    await requestJson<Item>(app, `/api/items/${created.body.id}/archive`, { method: "POST" });

    const restored = await requestJson<Item>(app, `/api/items/${created.body.id}/restore`, {
      method: "POST",
    });

    expect(restored.status).toBe(200);
    expect(restored.body.archivedAt).toBeNull();
  });

  it("未达成检查保持执行中并沉淀改进项", async () => {
    const { app } = await createTestContext();
    const created = await requestJson<Item>(app, "/api/items", {
      method: "POST",
      body: { title: "完成方案评审" },
    });
    await requestJson<Item>(app, `/api/items/${created.body.id}/start`, { method: "POST" });

    const res = await requestJson<SubmitReviewResult>(
      app,
      `/api/items/${created.body.id}/reviews`,
      {
        method: "POST",
        body: {
          achieved: false,
          evidence: "材料不完整",
          nextAction: "补齐材料后再评审",
        },
      },
    );

    expect(res.status).toBe(201);
    expect(res.body.review.achieved).toBe(false);
    expect(res.body.item.status).toBe("doing");
    expect(res.body.item.archivedAt).toBeNull();
    expect(res.body.action?.content).toBe("补齐材料后再评审");
  });

  it("时间范围起点晚于终点返回 400", async () => {
    const { app } = await createTestContext();
    const res = await requestJson<ApiErrorPayload>(
      app,
      `/api/items?from=${Date.now()}&to=${Date.now() - 1000}`,
    );

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("PATCH 可以更新标题与优先级", async () => {
    const { app } = await createTestContext();
    const created = await requestJson<Item>(app, "/api/items", {
      method: "POST",
      body: { title: "旧标题" },
    });

    const patched = await requestJson<Item>(app, `/api/items/${created.body.id}`, {
      method: "PATCH",
      body: { title: "新标题", priority: 1 },
    });

    expect(patched.status).toBe(200);
    expect(patched.body.title).toBe("新标题");
    expect(patched.body.priority).toBe(1);
  });

  it("PATCH 空对象返回 400", async () => {
    const { app } = await createTestContext();
    const created = await requestJson<Item>(app, "/api/items", {
      method: "POST",
      body: { title: "空更新" },
    });

    const res = await requestJson<ApiErrorPayload>(app, `/api/items/${created.body.id}`, {
      method: "PATCH",
      body: {},
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("列表支持状态、关键词、今日截止与包含归档", async () => {
    const { app } = await createTestContext();
    const plan = await requestJson<Item>(app, "/api/items", {
      method: "POST",
      body: { title: "写周报", dueAt: dayjs().hour(18).valueOf() },
    });
    const doing = await requestJson<Item>(app, "/api/items", {
      method: "POST",
      body: { title: "做比价" },
    });
    await requestJson<Item>(app, `/api/items/${doing.body.id}/start`, { method: "POST" });

    const archivedItem = await requestJson<Item>(app, "/api/items", {
      method: "POST",
      body: { title: "已归档的旧事" },
    });
    await requestJson<Item>(app, `/api/items/${archivedItem.body.id}/archive`, {
      method: "POST",
    });

    const doingList = await requestJson<PageResult<Item>>(app, "/api/items?status=doing");
    expect(doingList.body.items.map((item) => item.id)).toEqual([doing.body.id]);

    const search = await requestJson<PageResult<Item>>(app, "/api/items?q=%E5%91%A8%E6%8A%A5");
    expect(search.body.items.map((item) => item.id)).toEqual([plan.body.id]);

    const today = await requestJson<PageResult<Item>>(app, "/api/items?due=today");
    expect(today.body.items.map((item) => item.id)).toContain(plan.body.id);

    const withArchived = await requestJson<PageResult<Item>>(
      app,
      "/api/items?archived=include",
    );
    expect(withArchived.body.items.map((item) => item.id)).toContain(archivedItem.body.id);

    const onlyArchived = await requestJson<PageResult<Item>>(
      app,
      "/api/items?archived=only",
    );
    expect(onlyArchived.body.items.map((item) => item.id)).toEqual([archivedItem.body.id]);
  });

  it("列表按 updatedAt + id 键集分页，游标可翻到下一页", async () => {
    const { app } = await createTestContext();

    const first = await requestJson<Item>(app, "/api/items", {
      method: "POST",
      body: { title: "分页一" },
    });
    const second = await requestJson<Item>(app, "/api/items", {
      method: "POST",
      body: { title: "分页二" },
    });
    const third = await requestJson<Item>(app, "/api/items", {
      method: "POST",
      body: { title: "分页三" },
    });

    const page1 = await requestJson<PageResult<Item>>(app, "/api/items?limit=2");
    expect(page1.body.items).toHaveLength(2);
    expect(page1.body.nextCursor).not.toBeNull();

    const page2 = await requestJson<PageResult<Item>>(
      app,
      `/api/items?limit=2&cursor=${encodeURIComponent(page1.body.nextCursor ?? "")}`,
    );
    expect(page2.body.items).toHaveLength(1);
    expect(page2.body.nextCursor).toBeNull();

    const seen = [...page1.body.items, ...page2.body.items].map((item) => item.id);
    expect(seen).toEqual([third.body.id, second.body.id, first.body.id]);
    expect(new Set(seen).size).toBe(3);
  });

  it("非法游标返回 400", async () => {
    const { app } = await createTestContext();
    const res = await requestJson<ApiErrorPayload>(app, "/api/items?cursor=not-a-cursor");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("导出接口返回四张表", async () => {
    const { app } = await createTestContext();
    await requestJson<Item>(app, "/api/items", {
      method: "POST",
      body: { title: "待导出事项" },
    });

    const res = await requestJson<ExportPayload>(app, "/api/export");
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(Array.isArray(res.body.logs)).toBe(true);
    expect(Array.isArray(res.body.reviews)).toBe(true);
    expect(Array.isArray(res.body.actions)).toBe(true);
    expect(Array.isArray(res.body.planNodes)).toBe(true);
  });
});

describe("API：方案与节点", () => {
  it("建树→勾选→推导完成→重排→删除全链路，自动日志随响应返回", async () => {
    const { app } = await createTestContext();
    const item = await requestJson<Item>(app, "/api/items", { method: "POST", body: { title: "API 树" } });
    const id = item.body.id;

    const nodeRes = await requestJson<PlanMutationResult>(app, `/api/items/${id}/plan-nodes`, {
      method: "POST",
      body: { kind: "node", title: "节点一" },
    });
    expect(nodeRes.status).toBe(201);
    const node = nodeRes.body.tree[0]!;
    expect(nodeRes.body.logs[0]!.kind).toBe("node");

    const planRes = await requestJson<PlanMutationResult>(app, `/api/items/${id}/plan-nodes`, {
      method: "POST",
      body: { kind: "plan", parentId: node.id, title: "方案一" },
    });
    expect(planRes.status).toBe(201);
    const plan = planRes.body.tree[0]!.children![0]!;

    const checked = await requestJson<PlanMutationResult>(app, `/api/items/${id}/plan-nodes/${plan.id}`, {
      method: "PATCH",
      body: { done: true },
    });
    expect(checked.status).toBe(200);
    expect(checked.body.tree[0]!.done).toBe(true);
    expect(checked.body.logs).toHaveLength(2);

    const tree = await requestJson<PlanNode[]>(app, `/api/items/${id}/plan-tree`);
    expect(tree.status).toBe(200);
    expect(tree.body[0]!.children).toHaveLength(1);

    const secondNode = await requestJson<PlanMutationResult>(app, `/api/items/${id}/plan-nodes`, {
      method: "POST",
      body: { kind: "node", title: "节点二" },
    });
    const reordered = await requestJson<PlanMutationResult>(app, `/api/items/${id}/plan-nodes/reorder`, {
      method: "POST",
      body: { parentId: null, orderedIds: [secondNode.body.tree[1]!.id, node.id] },
    });
    expect(reordered.status).toBe(200);
    expect(reordered.body.tree.map((n) => n.title)).toEqual(["节点二", "节点一"]);

    const removed = await requestJson<PlanMutationResult>(app, `/api/items/${id}/plan-nodes/${plan.id}`, {
      method: "DELETE",
    });
    expect(removed.status).toBe(200);
    expect(removed.body.tree.find((n) => n.id === node.id)!.children).toHaveLength(0);
  });

  it("参数与状态校验：方案缺父级 400、空节点勾选 409、done 事项 409", async () => {
    const { app } = await createTestContext();
    const item = await requestJson<Item>(app, "/api/items", { method: "POST", body: { title: "校验树" } });
    const id = item.body.id;

    const bad = await requestJson<ApiErrorPayload>(app, `/api/items/${id}/plan-nodes`, {
      method: "POST",
      body: { kind: "plan", title: "无父方案" },
    });
    expect(bad.status).toBe(400);

    const nodeRes = await requestJson<PlanMutationResult>(app, `/api/items/${id}/plan-nodes`, {
      method: "POST",
      body: { kind: "node", title: "空节点" },
    });
    const emptyToggle = await requestJson<ApiErrorPayload>(app, `/api/items/${id}/plan-nodes/${nodeRes.body.tree[0]!.id}`, {
      method: "PATCH",
      body: { done: true },
    });
    expect(emptyToggle.status).toBe(409);

    await requestJson(app, `/api/items/${id}/start`, { method: "POST" });
    await requestJson(app, `/api/items/${id}/reviews`, {
      method: "POST",
      body: { achieved: true, evidence: "全部完成" },
    });
    const sealed = await requestJson<ApiErrorPayload>(app, `/api/items/${id}/plan-nodes`, {
      method: "POST",
      body: { kind: "node", title: "迟到的节点" },
    });
    expect(sealed.status).toBe(409);
    expect(sealed.body.error.code).toBe("INVALID_STATE_TRANSITION");
  });
});
