import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { AppError } from "../lib/errors.js";
import {
  addLog,
  createItem,
  getItemDetail,
  startItem,
} from "../services/item-service.js";
import { submitReview } from "../services/review-service.js";
import { createTestContext, managePoolLifecycle } from "../test/helpers.js";

managePoolLifecycle();

async function expectError(fn: () => Promise<unknown>, code: string): Promise<void> {
  try {
    await fn();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe(code);
    return;
  }
  throw new Error(`预期抛出 ${code}，但没有抛错`);
}

const future = (): number => Date.now() + 7 * 86400000;

describe("review service：检查与处置", () => {
  it("达成后事项变为 done", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "完成方案评审" });
      await startItem(db, item.id);

      const result = await submitReview(db, ctx.projectId, item.id, { achieved: true, evidence: "已完成并验证" });

      expect(result.review.achieved).toBe(true);
      expect(result.review.outcome).toBeNull();
      expect(result.item.status).toBe("done");
      expect(result.action).toBeNull();
      expect(result.carriedItems).toEqual([]);
    });
  });

  it("达成时保留经验/下一步，忽略偏差与原因", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "完成方案评审" });
      await startItem(db, item.id);

      const result = await submitReview(db, ctx.projectId, item.id, {
        achieved: true,
        evidence: "已完成并验证",
        gap: "不该保存",
        reason: "也不该保存",
        nextAction: "沉淀可复用的评审模板",
      });

      expect(result.review.gap).toBeNull();
      expect(result.review.reason).toBeNull();
      expect(result.review.nextAction).toBe("沉淀可复用的评审模板");
      expect(result.action?.content).toBe("沉淀可复用的评审模板");
      expect((await getItemDetail(db, item.id)).actions).toHaveLength(1);
    });
  });

  it("未达成选择继续：更新截止时间并回到 doing", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "完成方案评审" });
      await startItem(db, item.id);
      const dueAt = future();

      const result = await submitReview(db, ctx.projectId, item.id, {
        achieved: false,
        gap: "只完成 60%",
        outcome: "continue",
        dueAt,
      });

      expect(result.item.status).toBe("doing");
      expect(result.item.dueAt).toBe(dueAt);
      expect(result.review.outcome).toBe("continue");

      const detail = await getItemDetail(db, item.id);
      expect(detail.reviews[0]?.gap).toBe("只完成 60%");
      expect(detail.archivedAt).toBeNull();
    });
  });

  it("未达成且偏差、原因都为空时被拒绝", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "完成方案评审" });
      await startItem(db, item.id);

      await expectError(
        () =>
          submitReview(db, ctx.projectId, item.id, {
            achieved: false,
            gap: "  ",
            reason: null,
            outcome: "continue",
            dueAt: future(),
          }),
        "REVIEW_REQUIRES_REASON",
      );
      expect((await getItemDetail(db, item.id)).reviews).toHaveLength(0);
    });
  });

  it("继续当前事项必须给未来截止时间", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "完成方案评审" });
      await startItem(db, item.id);

      await expectError(
        () => submitReview(db, ctx.projectId, item.id, { achieved: false, reason: "没做完", outcome: "continue" }),
        "VALIDATION_ERROR",
      );

      await expectError(
        () =>
          submitReview(db, ctx.projectId, item.id, {
            achieved: false,
            reason: "没做完",
            outcome: "continue",
            dueAt: Date.now() - 1000,
          }),
        "VALIDATION_ERROR",
      );
    });
  });

  it("未达成选择放弃：事项归档", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "不再做的事" });
      await startItem(db, item.id);

      const result = await submitReview(db, ctx.projectId, item.id, {
        achieved: false,
        reason: "需求取消",
        outcome: "abandon",
      });

      expect(result.item.archivedAt).not.toBeNull();
      expect(result.item.status).toBe("doing");
      expect(result.carriedItems).toEqual([]);
      const detail = await getItemDetail(db, item.id);
      expect(detail.reviews[0]?.outcome).toBe("abandon");
    });
  });

  it("未达成选择顺延：生成下一轮计划并归档原事项", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "完成方案评审", tags: ["工作"] });
      await startItem(db, item.id);
      await addLog(db, ctx.projectId, item.id, { content: "评审只过了一半" });
      const dueAt = future();

      const result = await submitReview(db, ctx.projectId, item.id, {
        achieved: false,
        gap: "材料不完整",
        outcome: "carryOver",
        dueAt,
        tasks: [{ title: "补齐材料后再评审" }, { title: "同步评审意见" }],
      });

      expect(result.carriedItems).toHaveLength(2);
      expect(result.carriedItems.every((row) => row.status === "plan")).toBe(true);
      expect(result.carriedItems.every((row) => row.carriedFromItemId === item.id)).toBe(true);
      expect(result.carriedItems[0]?.dueAt).toBe(dueAt);
      expect(result.carriedItems[0]?.tags).toEqual(["工作"]);
      expect(result.item.archivedAt).not.toBeNull();
    });
  });

  it("顺延必须至少保留一条事项", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "完成方案评审" });
      await startItem(db, item.id);

      await expectError(
        () =>
          submitReview(db, ctx.projectId, item.id, {
            achieved: false,
            reason: "没做完",
            outcome: "carryOver",
            dueAt: future(),
            tasks: [],
          }),
        "VALIDATION_ERROR",
      );
    });
  });

  it("plan 状态不能提交检查", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "还没开始的事" });

      await expectError(
        () => submitReview(db, ctx.projectId, item.id, { achieved: true, evidence: "已完成并验证" }),
        "INVALID_STATE_TRANSITION",
      );
    });
  });

  it("已归档事项不能提交检查", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "已放弃的事" });
      await startItem(db, item.id);
      await submitReview(db, ctx.projectId, item.id, { achieved: false, reason: "不做了", outcome: "abandon" });

      await expectError(
        () => submitReview(db, ctx.projectId, item.id, { achieved: true, evidence: "已完成并验证" }),
        "ARCHIVED_ITEM",
      );
    });
  });

  it("nextAction 会生成改进项并出现在事项详情", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "完成方案评审" });
      await startItem(db, item.id);

      const result = await submitReview(db, ctx.projectId, item.id, {
        achieved: false,
        reason: "评审会排期冲突",
        nextAction: "提前一天锁定评审会议室",
        outcome: "continue",
        dueAt: future(),
      });

      expect(result.action).not.toBeNull();
      expect(result.action?.content).toBe("提前一天锁定评审会议室");

      const detail = await getItemDetail(db, item.id);
      expect(detail.actions).toHaveLength(1);
      expect(detail.actions[0]?.reviewId).toBe(detail.reviews[0]?.id);
    });
  });

  it("已完成事项再次检查被拒绝", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "完成方案评审" });
      await startItem(db, item.id);
      await submitReview(db, ctx.projectId, item.id, { achieved: true, evidence: "已完成并验证" });

      await expectError(
        () => submitReview(db, ctx.projectId, item.id, { achieved: true, evidence: "已完成并验证" }),
        "INVALID_STATE_TRANSITION",
      );
    });
  });

  it("检查历史按时间倒序返回", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "迭代一版" });
      await startItem(db, item.id);
      await submitReview(db, ctx.projectId, item.id, {
        achieved: false,
        reason: "需求变更",
        outcome: "continue",
        dueAt: future(),
      });
    await db.execute(
      sql`update app.reviews set created_at = created_at - interval '1 second' where item_id = ${item.id}`,
    );
      await submitReview(db, ctx.projectId, item.id, { achieved: true, evidence: "已完成并验证" });

      const detail = await getItemDetail(db, item.id);
      expect(detail.reviews).toHaveLength(2);
      expect(detail.reviews[0]?.achieved).toBe(true);
    });
  });
});
