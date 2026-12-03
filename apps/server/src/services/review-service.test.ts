import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { AppError } from "../lib/errors.js";
import { createItem, getItemDetail, startItem } from "../services/item-service.js";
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

describe("review service：检查", () => {
  it("达成后事项变为 done", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "完成方案评审" });
      await startItem(db, item.id);

      const result = await submitReview(db, ctx.projectId, item.id, {
        achieved: true,
        evidence: "已完成并验证",
      });

      expect(result.review.achieved).toBe(true);
      expect(result.review.evidence).toBe("已完成并验证");
      expect(result.item.status).toBe("done");
      expect(result.action).toBeNull();
    });
  });

  it("未达成只记录实际结果，事项保持执行中", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "完成方案评审" });
      await startItem(db, item.id);

      const result = await submitReview(db, ctx.projectId, item.id, {
        achieved: false,
        evidence: "只完成 60%",
        nextAction: "先补齐材料",
      });

      expect(result.review.achieved).toBe(false);
      expect(result.review.evidence).toBe("只完成 60%");
      expect(result.review.nextAction).toBe("先补齐材料");
      expect(result.item.status).toBe("doing");
      expect(result.action?.content).toBe("先补齐材料");

      const detail = await getItemDetail(db, item.id);
      expect(detail.reviews[0]?.evidence).toBe("只完成 60%");
      expect(detail.actions).toHaveLength(1);
    });
  });

  it("未达成后可以继续执行并再次检查", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "迭代检查" });
      await startItem(db, item.id);
      await submitReview(db, ctx.projectId, item.id, { achieved: false, evidence: "第一轮未通过" });
      const result = await submitReview(db, ctx.projectId, item.id, {
        achieved: true,
        evidence: "第二轮已通过",
      });

      expect(result.item.status).toBe("done");
      expect((await getItemDetail(db, item.id)).reviews).toHaveLength(2);
    });
  });

  it("实际结果为空时拒绝", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "完成方案评审" });
      await startItem(db, item.id);

      await expectError(
        () => submitReview(db, ctx.projectId, item.id, { achieved: false, evidence: "  " }),
        "VALIDATION_ERROR",
      );
      expect((await getItemDetail(db, item.id)).reviews).toHaveLength(0);
    });
  });

  it("plan 状态不能提交检查", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "还没开始的事项" });

      await expectError(
        () => submitReview(db, ctx.projectId, item.id, { achieved: true, evidence: "已完成并验证" }),
        "INVALID_STATE_TRANSITION",
      );
    });
  });

  it("已完成事项不能再次检查", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "完成方案评审" });
      await startItem(db, item.id);
      await submitReview(db, ctx.projectId, item.id, { achieved: true, evidence: "已完成并验证" });

      await expectError(
        () => submitReview(db, ctx.projectId, item.id, { achieved: true, evidence: "再次检查" }),
        "INVALID_STATE_TRANSITION",
      );
    });
  });

  it("检查历史按时间倒序返回", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "迭代一脚" });
      await startItem(db, item.id);
      await submitReview(db, ctx.projectId, item.id, { achieved: false, evidence: "第一轮" });
      await db.execute(
        sql`update app.reviews set created_at = created_at - interval '1 second' where item_id = ${item.id}`,
      );
      await submitReview(db, ctx.projectId, item.id, { achieved: true, evidence: "已完成" });

      const detail = await getItemDetail(db, item.id);
      expect(detail.reviews).toHaveLength(2);
      expect(detail.reviews[0]?.evidence).toBe("已完成");
    });
  });
});