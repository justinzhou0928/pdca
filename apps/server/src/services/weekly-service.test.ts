import { describe, expect, it } from "vitest";
import { AppError } from "../lib/errors.js";
import { getWeeklyDashboard } from "../services/weekly-service.js";
import { addLog, createItem, startItem } from "../services/item-service.js";
import { submitReview } from "../services/review-service.js";
import { createTestContext, managePoolLifecycle } from "../test/helpers.js";

managePoolLifecycle();

const future = (): number => Date.now() + 7 * 86400000;

describe("weekly service：周检查", () => {
  it("空库返回零值", async () => {
    const t = await createTestContext();
    await t.inProject(async (db) => {
      const summary = await getWeeklyDashboard(db);

      expect(summary.counts).toEqual({ planned: 0, logs: 0, reviews: 0, achieved: 0 });
      expect(summary.reviews).toEqual([]);
      expect(summary.openActions).toBe(0);
    });
  });

  it("统计本周计划、执行、检查与达成，并列出明细", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const done = await createItem(db, ctx.projectId, { title: "完成方案评审" });
      await startItem(db, done.id);
      await addLog(db, ctx.projectId, done.id, { content: "评审完成" });
      await submitReview(db, ctx.projectId, done.id, { achieved: true, evidence: "已完成并验证" });

      const carried = await createItem(db, ctx.projectId, { title: "补数据" });
      await startItem(db, carried.id);
      await submitReview(db, ctx.projectId, carried.id, {
        achieved: false,
        reason: "数据缺失",
        nextAction: "补数据后重跑",
        outcome: "carryOver",
        dueAt: future(),
        tasks: [{ title: "补齐附件" }],
      });

      const summary = await getWeeklyDashboard(db);

      // 本体 2 条，加上顺延生成的 1 条下一轮计划
      expect(summary.counts.planned).toBe(3);
      expect(summary.counts.logs).toBe(1);
      expect(summary.counts.reviews).toBe(2);
      expect(summary.counts.achieved).toBe(1);
      expect(summary.reviews).toHaveLength(2);
      expect(
        summary.reviews.some(
          (entry) => entry.item.title === "补数据" && entry.review.outcome === "carryOver",
        ),
      ).toBe(true);
      expect(summary.openActions).toBe(1);
    });
  });

  it("week 参数非法时被拒绝", async () => {
    const t = await createTestContext();
    await t.inProject(async (db) => {
      try {
        await getWeeklyDashboard(db, "2026-99");
        throw new Error("应当抛错");
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).code).toBe("VALIDATION_ERROR");
      }
    });
  });

  it("按指定周查询不会包含本周数据", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      await createItem(db, ctx.projectId, { title: "本周新增" });

      const past = await getWeeklyDashboard(db, "2020-W10");

      expect(past.counts.planned).toBe(0);
      expect(past.week).toBe("2020-W10");
    });
  });
});
