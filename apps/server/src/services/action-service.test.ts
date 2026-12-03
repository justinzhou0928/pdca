import { describe, expect, it } from "vitest";
import { AppError } from "../lib/errors.js";
import { convertAction } from "../services/action-service.js";
import { createItem, getItemDetail, startItem } from "../services/item-service.js";
import { submitReview } from "../services/review-service.js";
import {
  createTestContext,
  listAllActions,
  managePoolLifecycle,
  type TestContext,
} from "../test/helpers.js";
import type { PgDb, ProjectContext } from "../db/pg/client.js";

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

async function seedAction(db: PgDb, ctx: ProjectContext) {
  const item = await createItem(db, ctx.projectId, { title: "检查来源" });
  await startItem(db, item.id);
  const result = await submitReview(db, ctx.projectId, item.id, {
    achieved: false,
    reason: "排期冲突",
    nextAction: "提前锁定评审会议室",
    outcome: "continue",
    dueAt: Date.now() + 7 * 86400000,
  });
  if (!result.action) throw new Error("未生成改进项");
  return { item, action: result.action };
}

describe("action service：改进项池", () => {
  it("默认只返回未转换的改进项，并带来源事项", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const { item } = await seedAction(db, ctx);

      const open = await listAllActions(db, "open");

      expect(open).toHaveLength(1);
      expect(open[0]?.content).toBe("提前锁定评审会议室");
      expect(open[0]?.itemId).toBe(item.id);
      expect(open[0]?.itemTitle).toBe("检查来源");
      expect(open[0]?.convertedToItemId).toBeNull();
    });
  });

  it("转换后生成 plan 状态的新事项并写回关系", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const { action } = await seedAction(db, ctx);

      const result = await convertAction(db, ctx.projectId, action.id);

      expect(result.item.status).toBe("plan");
      expect(result.item.title).toBe("提前锁定评审会议室");
      expect(result.action.convertedToItemId).toBe(result.item.id);
      expect(await listAllActions(db, "open")).toHaveLength(0);
      expect(await listAllActions(db, "converted")).toHaveLength(1);

      const detail = await getItemDetail(db, result.item.id);
      expect(detail.status).toBe("plan");
    });
  });

  it("同一条改进项不能重复转换", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const { action } = await seedAction(db, ctx);
      await convertAction(db, ctx.projectId, action.id);

      await expectError(() => convertAction(db, ctx.projectId, action.id), "ACTION_ALREADY_CONVERTED");
    });
  });

  it("转换不存在的改进项返回 404", async () => {
    const t: TestContext = await createTestContext();
    await t.inProject(async (db, ctx) => {
      await expectError(() => convertAction(db, ctx.projectId, 999999), "NOT_FOUND");
    });
  });
});
