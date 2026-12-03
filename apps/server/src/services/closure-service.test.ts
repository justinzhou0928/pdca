import { describe, expect, it } from "vitest";
import dayjs from "dayjs";
import { sql } from "drizzle-orm";
import { getClosureSummary } from "../services/closure-service.js";
import { addLog, archiveItem, createItem, startItem } from "../services/item-service.js";
import { submitReview } from "../services/review-service.js";
import { createTestContext, managePoolLifecycle } from "../test/helpers.js";

managePoolLifecycle();

describe("closure service：本周闭环", () => {
  it("空库返回零值", async () => {
    const t = await createTestContext();
    await t.inProject(async (db) => {
      const summary = await getClosureSummary(db);

      expect(summary.week).toEqual({
        planned: 0,
        logs: 0,
        reviews: 0,
        achieved: 0,
        actions: 0,
      });
      expect(summary.needsClose).toEqual([]);
      expect(summary.needsCloseCount).toBe(0);
      expect(summary.openActionCount).toBe(0);
    });
  });

  it("统计本周计划、执行、检查与达成", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const now = Date.now();

      const overdue = await createItem(db, ctx.projectId, { title: "过期未检查", dueAt: now - 86400000 });
      await startItem(db, overdue.id);
      await addLog(db, ctx.projectId, overdue.id, { content: "推进了一半" });
      await submitReview(db, ctx.projectId, overdue.id, {
        achieved: false,
        gap: "只完成一半",
        nextAction: "拆成两个更小的事项",
        outcome: "continue",
        dueAt: now + 7 * 86400000,
      });
      // 把截止时间改回过期，验证「待检查」的 overdue 判定
    await db.execute(
      sql`update app.items set due_at = to_timestamp(${(now - 86400000) / 1000.0}) where id = ${overdue.id}`,
    );

      const done = await createItem(db, ctx.projectId, { title: "已完成的事" });
      await startItem(db, done.id);
      await submitReview(db, ctx.projectId, done.id, { achieved: true, evidence: "已完成并验证" });

      await createItem(db, ctx.projectId, { title: "还没开始" });

      const summary = await getClosureSummary(db);

      expect(summary.week.planned).toBe(3);
      expect(summary.week.logs).toBe(1);
      expect(summary.week.reviews).toBe(2);
      expect(summary.week.achieved).toBe(1);
      expect(summary.needsCloseCount).toBe(1);
      expect(summary.needsClose[0]?.item.id).toBe(overdue.id);
      expect(summary.needsClose[0]?.reasons).toEqual(["overdue"]);
    });
  });

  it("执行中但没有执行记录会被标记", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "只开始了" });
      await startItem(db, item.id);

      const summary = await getClosureSummary(db);

      expect(summary.needsCloseCount).toBe(1);
      expect(summary.needsClose[0]?.reasons).toEqual(["noLog"]);
    });
  });

  it("同时过期又无记录的会带上两个原因", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "又过期又没记录", dueAt: Date.now() - 1000 });
      await startItem(db, item.id);

      const summary = await getClosureSummary(db);

      expect(summary.needsClose[0]?.reasons).toEqual(["overdue", "noLog"]);
    });
  });

  it("归档后的执行中事项不再计入待检查项", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "已放弃" });
      await startItem(db, item.id);
      await archiveItem(db, item.id);

      const summary = await getClosureSummary(db);

      expect(summary.needsCloseCount).toBe(0);
    });
  });

  it("未转化改进项会带上来源事项", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "检查来源" });
      await startItem(db, item.id);
      await submitReview(db, ctx.projectId, item.id, {
        achieved: false,
        reason: "排期冲突",
        nextAction: "提前锁定评审会议室",
        outcome: "continue",
        dueAt: Date.now() + 7 * 86400000,
      });

      const summary = await getClosureSummary(db);

      expect(summary.openActionCount).toBe(1);
      expect(summary.openActions[0]?.content).toBe("提前锁定评审会议室");
      expect(summary.openActions[0]?.itemId).toBe(item.id);
      expect(summary.openActions[0]?.itemTitle).toBe("检查来源");
    });
  });

  it("周区间从周一开始", async () => {
    const t = await createTestContext();
    await t.inProject(async (db) => {
      const summary = await getClosureSummary(db);
      const from = dayjs(summary.period.from);

      expect(from.day()).toBe(1);
      expect(dayjs(summary.period.to).diff(from, "day")).toBe(6);
    });
  });
});
