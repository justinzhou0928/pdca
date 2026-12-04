import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import dayjs from "dayjs";
import { AppError } from "../lib/errors.js";
import {
  addLog,
  archiveItem,
  createItem,
  getItemDetail,
  restoreItem,
  startItem,
  updateItem,
} from "../services/item-service.js";
import { createTestContext, listAllItems, managePoolLifecycle } from "../test/helpers.js";
import { submitReview } from "./review-service.js";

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

describe("item service：状态流转", () => {
  it("plan 可以开始执行并进入 doing", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "写周报" });

      expect(item.status).toBe("plan");
      expect((await startItem(db, item.id)).status).toBe("doing");
    });
  });

  it("重复开始执行会被拒绝", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "写周报" });
      await startItem(db, item.id);

      await expectError(() => startItem(db, item.id), "INVALID_STATE_TRANSITION");
    });
  });

  it("已完成事项不能归档", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "写周报" });
    await db.execute(sql`update app.items set status = 'done' where id = ${item.id}`);

      await expectError(() => archiveItem(db, item.id), "INVALID_STATE_TRANSITION");
    });
  });

  it("未完成事项可以归档，归档后禁止写日志", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "清理收件箱" });

      const archived = await archiveItem(db, item.id);
      expect(archived.archivedAt).not.toBeNull();

      await expectError(() => addLog(db, ctx.projectId, item.id, { content: "试写" }), "ARCHIVED_ITEM");
      await expectError(() => archiveItem(db, item.id), "ALREADY_ARCHIVED");
    });
  });

  it("归档事项不出现在默认列表，但可显式包含", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "清理收件箱" });
      await archiveItem(db, item.id);

      expect(await listAllItems(db, {})).toHaveLength(0);
      expect(await listAllItems(db, { includeArchived: "true" })).toHaveLength(1);
    });
  });
});

describe("item service：查询与更新", () => {
  it("按今日截止筛选", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      await createItem(db, ctx.projectId, { title: "今天的事", dueAt: dayjs().valueOf() });
      await createItem(db, ctx.projectId, { title: "明天的事", dueAt: dayjs().add(1, "day").valueOf() });

      const today = await listAllItems(db, { due: "today" });
      expect(today.map((item) => item.title)).toEqual(["今天的事"]);
    });
  });

  it("按标签筛选", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      await createItem(db, ctx.projectId, { title: "A", tags: ["工作"] });
      await createItem(db, ctx.projectId, { title: "B", tags: ["生活"] });

      const rows = await listAllItems(db, { tag: "工作" });
      expect(rows.map((item) => item.title)).toEqual(["A"]);
    });
  });

  it("按关键词搜索标题与预期结果", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      await createItem(db, ctx.projectId, { title: "供应商比价", goal: "输出三家对比表" });
      await createItem(db, ctx.projectId, { title: "周会纪要", goal: "同步给项目组" });

      expect((await listAllItems(db, { q: "比价" })).map((item) => item.title)).toEqual(["供应商比价"]);
      expect((await listAllItems(db, { q: "项目组" })).map((item) => item.title)).toEqual(["周会纪要"]);
      expect(await listAllItems(db, { q: "不存在" })).toHaveLength(0);
    });
  });

  it("按最近改动时间范围筛选", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "时间范围" });

      const fromRows = await listAllItems(db, { from: item.updatedAt - 1000 });
      expect(fromRows.map((row) => row.id)).toContain(item.id);
      expect(await listAllItems(db, { to: item.updatedAt - 1000 })).toHaveLength(0);
    });
  });

  it("只看已归档", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "已归档" });
      await archiveItem(db, item.id);

      expect((await listAllItems(db, { archived: "only" })).map((row) => row.id)).toEqual([item.id]);
      expect(await listAllItems(db, {})).toHaveLength(0);
    });
  });

  it("已完成事项不能再写执行记录", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "已完成的事" });
      await startItem(db, item.id);
      await submitReview(db, ctx.projectId, item.id, { achieved: true, evidence: "已完成并验证" });

      await expectError(() => addLog(db, ctx.projectId, item.id, { content: "补一条" }), "INVALID_STATE_TRANSITION");
    });
  });

  it("计划中的事项不能直接写执行记录", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "还没开始" });

      await expectError(() => addLog(db, ctx.projectId, item.id, { content: "先记一笔" }), "INVALID_STATE_TRANSITION");
    });
  });

  it("已完成事项不能再修改字段", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "已完成的事" });
      await startItem(db, item.id);
      await submitReview(db, ctx.projectId, item.id, { achieved: true, evidence: "已完成并验证" });

      await expectError(() => updateItem(db, item.id, { title: "改名" }), "INVALID_STATE_TRANSITION");
    });
  });

  it("归档事项可以恢复，状态回到归档前", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "先开始再归档" });
      await startItem(db, item.id);
      await archiveItem(db, item.id);

      const restored = await restoreItem(db, item.id);

      expect(restored.archivedAt).toBeNull();
      expect(restored.status).toBe("doing");
      const rows = await listAllItems(db, {});
      expect(rows.map((row) => row.id)).toContain(item.id);
    });
  });

  it("未归档的事项不能恢复", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "没归档" });

      await expectError(() => restoreItem(db, item.id), "INVALID_STATE_TRANSITION");
    });
  });

  it("更新标签与截止时间会持久化", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "A" });
      const dueAt = dayjs().add(2, "hour").valueOf();

      const updated = await updateItem(db, item.id, { tags: ["检查"], dueAt, priority: 1 });

      expect(updated.tags).toEqual(["检查"]);
      expect(updated.dueAt).toBe(dueAt);
      expect(updated.priority).toBe(1);
      expect((await getItemDetail(db, item.id)).tags).toEqual(["检查"]);
    });
  });
});

describe("item service：执行记录时间", () => {
  it("可补记过去时间，省略时记当前时间", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const item = await createItem(db, ctx.projectId, { title: "补记执行" });
      await startItem(db, item.id);

      const past = Date.now() - 2 * 24 * 60 * 60 * 1000;
      const backfilled = await addLog(db, ctx.projectId, item.id, {
        content: "前天做的",
        createdAt: past,
      });
      expect(backfilled.createdAt).toBe(past);

      const before = Date.now();
      const current = await addLog(db, ctx.projectId, item.id, { content: "刚做的" });
      expect(current.createdAt).toBeGreaterThanOrEqual(before);

      const detail = await getItemDetail(db, item.id);
      expect(detail.logs.map((log) => log.content)).toEqual(["刚做的", "前天做的"]);
    });
  });
});
