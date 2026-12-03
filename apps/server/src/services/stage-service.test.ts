import { describe, expect, it } from "vitest";
import { DAY_MS, startOfLocalDay } from "@pdca/shared";
import { addLog, createItem, startItem } from "./item-service.js";
import { getCheckQueue, getStageCounts } from "./stage-service.js";
import { createTestContext, managePoolLifecycle } from "../test/helpers.js";

managePoolLifecycle();

describe("stage service：检查队列", () => {
  it("只收今天到期或已逾期的执行中事项，有记录但未到期的不进来", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const now = Date.now();
      const noonToday = startOfLocalDay(now) + 12 * 60 * 60 * 1000;

      const future = await createItem(db, ctx.projectId, {
        title: "还在执行",
        dueAt: now + 3 * DAY_MS,
      });
      await startItem(db, future.id);
      await addLog(db, ctx.projectId, future.id, { content: "做了一半" });

      const today = await createItem(db, ctx.projectId, {
        title: "今天到期",
        dueAt: noonToday,
      });
      await startItem(db, today.id);

      const late = await createItem(db, ctx.projectId, {
        title: "已逾期",
        dueAt: now - DAY_MS,
      });
      await startItem(db, late.id);

      const noDue = await createItem(db, ctx.projectId, { title: "无截止" });
      await startItem(db, noDue.id);
      await addLog(db, ctx.projectId, noDue.id, { content: "有记录也不进队列" });

      const queue = await getCheckQueue(db, now);
      expect(queue.map((entry) => entry.item.title)).toEqual(["已逾期", "今天到期"]);
    });
  });

  it("阶段计数的待检查数与队列口径一致", async () => {
    const t = await createTestContext();
    await t.inProject(async (db, ctx) => {
      const now = Date.now();
      const noonToday = startOfLocalDay(now) + 12 * 60 * 60 * 1000;

      const future = await createItem(db, ctx.projectId, {
        title: "未到期",
        dueAt: now + 2 * DAY_MS,
      });
      await startItem(db, future.id);
      await addLog(db, ctx.projectId, future.id, { content: "有记录" });

      const today = await createItem(db, ctx.projectId, {
        title: "今天到期",
        dueAt: noonToday,
      });
      await startItem(db, today.id);

      const counts = await getStageCounts(db);
      expect(counts.reviewable).toBe(1);
      expect(counts.doing).toBe(2);
    });
  });
});
