import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { PlanNode } from "@pdca/shared";
import { createItem, getItemDetail, listItemsPage, startItem } from "./item-service.js";
import { addLog, deleteLog, updateLog } from "./log-service.js";
import { exportAll } from "./export-service.js";
import {
  createPlanNode,
  deletePlanNode,
  getPlanTree,
  reorderPlanNodes,
  updatePlanNode,
} from "./plan-node-service.js";
import { createTestContext, managePoolLifecycle, type TestContext } from "../test/helpers.js";
import { items } from "../db/pg/schema.js";

managePoolLifecycle();

interface Seed {
  itemId: number;
  tree: PlanNode[];
}

/** 建事项 + 1 节点 + 2 方案，返回最新树快照；后续操作各自开事务。 */
async function seedTree(t: TestContext): Promise<Seed> {
  return t.inProject(async (db, ctx) => {
    const item = await createItem(db, ctx.projectId, { title: "重构看板" });
    await createPlanNode(db, ctx.projectId, item.id, { kind: "node", title: "1. 拆分组件" });
    const tree1 = await getPlanTree(db, item.id);
    const nodeId = tree1[0]!.id;
    await createPlanNode(db, ctx.projectId, item.id, {
      kind: "plan",
      parentId: nodeId,
      title: "梳理依赖关系图",
    });
    await createPlanNode(db, ctx.projectId, item.id, {
      kind: "plan",
      parentId: nodeId,
      title: "产出重构清单",
    });
    return { itemId: item.id, tree: await getPlanTree(db, item.id) };
  });
}

function firstPlan(seed: Seed): PlanNode {
  return seed.tree[0]!.children![0]!;
}

describe("plan-node service：方案与节点树", () => {
  it("创建节点与方案：树形结构、排序、自动留痕与操作者", async () => {
    const t = await createTestContext();
    const seed = await seedTree(t);
    const node = seed.tree[0]!;

    expect(node.kind).toBe("node");
    expect(node.children!.map((c) => c.title)).toEqual(["梳理依赖关系图", "产出重构清单"]);
    expect(node.position).toBe(1);
    expect(firstPlan(seed).position).toBe(1);
    expect(firstPlan(seed).done).toBe(false);
    expect(node.done).toBe(false);

    await t.inProject(async (db) => {
      const detail = await getItemDetail(db, seed.itemId);
      const nodeLogs = detail.logs.filter((log) => log.kind === "node");
      expect(nodeLogs.map((log) => log.content)).toEqual([
        "＋ 新增方案「产出重构清单」（节点「1. 拆分组件」）",
        "＋ 新增方案「梳理依赖关系图」（节点「1. 拆分组件」）",
        "＋ 新增节点「1. 拆分组件」",
      ]);
      expect(nodeLogs[0]!.planNodeId).not.toBeNull();
      expect(nodeLogs[0]!.createdBy?.name).toBe("测试用户");
    });
  });

  it("勾选方案：完成时间与留痕；最后一条完成触发节点推导日志", async () => {
    const t = await createTestContext();
    const seed = await seedTree(t);
    const node = seed.tree[0]!;
    const [first, second] = node.children!;

    await t.inProject(async (db, ctx) => {
      const step1 = await updatePlanNode(db, ctx.projectId, seed.itemId, first!.id, { done: true });
      expect(step1.tree[0]!.done).toBe(false);
      expect(step1.logs.map((log) => log.content)).toEqual([
        "✔ 完成方案「梳理依赖关系图」（节点「1. 拆分组件」）",
      ]);
      expect(step1.tree[0]!.children![0]!.doneAt).not.toBeNull();

      const step2 = await updatePlanNode(db, ctx.projectId, seed.itemId, second!.id, { done: true });
      expect(step2.tree[0]!.done).toBe(true);
      expect(step2.logs.map((log) => log.content)).toEqual([
        "✔ 完成方案「产出重构清单」（节点「1. 拆分组件」）",
        "✔ 节点「1. 拆分组件」全部方案完成",
      ]);

      const again = await updatePlanNode(db, ctx.projectId, seed.itemId, second!.id, { done: true });
      expect(again.logs).toHaveLength(0);

      const unchecked = await updatePlanNode(db, ctx.projectId, seed.itemId, first!.id, { done: false });
      expect(unchecked.tree[0]!.done).toBe(false);
      expect(unchecked.tree[0]!.children![0]!.doneAt).toBeNull();
      expect(unchecked.logs[0]!.content).toBe("↩ 取消完成方案「梳理依赖关系图」");
    });
  });

  it("节点复选框：空节点拒绝；批量勾选与取消各留一条汇总日志", async () => {
    const t = await createTestContext();
    const seed = await seedTree(t);
    const nodeId = seed.tree[0]!.id;

    await t.inProject(async (db, ctx) => {
      const created = await createPlanNode(db, ctx.projectId, seed.itemId, {
        kind: "node",
        title: "2. 空节点",
      });
      const empty = created.tree[1]!;
      await expect(
        updatePlanNode(db, ctx.projectId, seed.itemId, empty.id, { done: true }),
      ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION" });

      const batch = await updatePlanNode(db, ctx.projectId, seed.itemId, nodeId, { done: true });
      expect(batch.tree[0]!.done).toBe(true);
      expect(batch.logs.map((log) => log.content)).toEqual([
        "✔ 批量完成节点「1. 拆分组件」的 2 条方案",
      ]);

      const noop = await updatePlanNode(db, ctx.projectId, seed.itemId, nodeId, { done: true });
      expect(noop.logs).toHaveLength(0);

      const off = await updatePlanNode(db, ctx.projectId, seed.itemId, nodeId, { done: false });
      expect(off.tree[0]!.done).toBe(false);
      expect(off.logs[0]!.content).toBe("↩ 取消节点「1. 拆分组件」的全部方案");
    });
  });

  it("改标题：实质调整留痕，错别字级小改只保存不留痕", async () => {
    const t = await createTestContext();
    const seed = await seedTree(t);
    const planId = firstPlan(seed).id;

    await t.inProject(async (db, ctx) => {
      const big = await updatePlanNode(db, ctx.projectId, seed.itemId, planId, {
        title: "梳理依赖关系图并输出边界矩阵",
      });
      expect(big.tree[0]!.children![0]!.title).toBe("梳理依赖关系图并输出边界矩阵");
      expect(big.logs[0]!.content).toBe(
        "✎ 调整方案「梳理依赖关系图」→「梳理依赖关系图并输出边界矩阵」",
      );

      const same = await updatePlanNode(db, ctx.projectId, seed.itemId, planId, {
        title: "梳理依赖关系图并输出边界矩阵",
      });
      expect(same.logs).toHaveLength(0);

      const small = await updatePlanNode(db, ctx.projectId, seed.itemId, planId, {
        title: "梳理依赖关系图并输出边界清单",
      });
      expect(small.tree[0]!.children![0]!.title).toBe("梳理依赖关系图并输出边界清单");
      expect(small.logs).toHaveLength(0);
    });
  });

  it("删除：方案留痕含节点名；节点级联删除并汇总条数", async () => {
    const t = await createTestContext();
    const seed = await seedTree(t);
    const node = seed.tree[0]!;
    const second = node.children![1]!;

    await t.inProject(async (db, ctx) => {
      const removed = await deletePlanNode(db, ctx.projectId, seed.itemId, second.id);
      expect(removed.tree[0]!.children).toHaveLength(1);
      expect(removed.logs[0]!.content).toBe("－ 删除方案「产出重构清单」（节点「1. 拆分组件」）");

      const removedNode = await deletePlanNode(db, ctx.projectId, seed.itemId, node.id);
      expect(removedNode.tree).toHaveLength(0);
      expect(removedNode.logs[0]!.content).toBe("－ 删除节点「1. 拆分组件」（含 1 条方案）");
    });
  });

  it("删除无方案的节点不留「含」字样", async () => {
    const t = await createTestContext();
    const seed = await seedTree(t);

    await t.inProject(async (db, ctx) => {
      const created = await createPlanNode(db, ctx.projectId, seed.itemId, {
        kind: "node",
        title: "9. 光杆节点",
      });
      const lonely = created.tree.find((n) => n.title === "9. 光杆节点")!;
      const result = await deletePlanNode(db, ctx.projectId, seed.itemId, lonely.id);
      expect(result.logs[0]!.content).toBe("－ 删除节点「9. 光杆节点」");
    });
  });

  it("重排：节点层与方案层各自生效；跨级或数量不符拒绝", async () => {
    const t = await createTestContext();
    const seed = await seedTree(t);
    const node = seed.tree[0]!;
    const [first, second] = node.children!;

    await t.inProject(async (db, ctx) => {
      const created = await createPlanNode(db, ctx.projectId, seed.itemId, {
        kind: "node",
        title: "2. 联调",
      });
      const other = created.tree[1]!;

      const swapped = await reorderPlanNodes(db, seed.itemId, {
        parentId: null,
        orderedIds: [other.id, node.id],
      });
      expect(swapped.tree.map((n) => n.title)).toEqual(["2. 联调", "1. 拆分组件"]);
      expect(swapped.logs).toHaveLength(0);

      const reorderedPlans = await reorderPlanNodes(db, seed.itemId, {
        parentId: node.id,
        orderedIds: [second!.id, first!.id],
      });
      expect(
        reorderedPlans.tree.find((n) => n.id === node.id)!.children!.map((c) => c.title),
      ).toEqual(["产出重构清单", "梳理依赖关系图"]);

      await expect(
        reorderPlanNodes(db, seed.itemId, { parentId: first!.id, orderedIds: [first!.id, second!.id] }),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
      await expect(
        reorderPlanNodes(db, seed.itemId, { parentId: null, orderedIds: [node.id, first!.id] }),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
      await expect(
        reorderPlanNodes(db, seed.itemId, { parentId: null, orderedIds: [node.id] }),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    });
  });

  it("状态封存：done 与归档事项拒绝一切树写操作", async () => {
    const t = await createTestContext();
    const seed = await seedTree(t);
    const planId = firstPlan(seed).id;

    await t.inProject(async (db, ctx) => {
      await db.update(items).set({ status: "done" }).where(eq(items.id, seed.itemId));
      await expect(
        createPlanNode(db, ctx.projectId, seed.itemId, { kind: "node", title: "x" }),
      ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION" });
      await expect(
        updatePlanNode(db, ctx.projectId, seed.itemId, planId, { done: true }),
      ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION" });
      await expect(deletePlanNode(db, ctx.projectId, seed.itemId, planId)).rejects.toMatchObject({
        code: "INVALID_STATE_TRANSITION",
      });
      await expect(
        reorderPlanNodes(db, seed.itemId, { parentId: null, orderedIds: [planId] }),
      ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION" });

      await db
        .update(items)
        .set({ status: "doing", archivedAt: new Date() })
        .where(eq(items.id, seed.itemId));
      await expect(
        createPlanNode(db, ctx.projectId, seed.itemId, { kind: "node", title: "x" }),
      ).rejects.toMatchObject({ code: "ARCHIVED_ITEM" });

      const tree = await getPlanTree(db, seed.itemId);
      expect(tree.length).toBeGreaterThan(0);
    });
  });

  it("不存在的对象：事项 404、节点 404、挂到方案下 400", async () => {
    const t = await createTestContext();
    const seed = await seedTree(t);
    const planId = firstPlan(seed).id;

    await t.inProject(async (db, ctx) => {
      await expect(getPlanTree(db, 99999999)).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(
        createPlanNode(db, ctx.projectId, 99999999, { kind: "node", title: "x" }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(
        updatePlanNode(db, ctx.projectId, seed.itemId, 99999999, { done: true }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(
        createPlanNode(db, ctx.projectId, seed.itemId, {
          kind: "plan",
          parentId: planId,
          title: "x",
        }),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    });
  });

  it("自动记录不可编辑、不可删除；手动记录不受影响", async () => {
    const t = await createTestContext();
    const seed = await seedTree(t);

    await t.inProject(async (db, ctx) => {
      await startItem(db, seed.itemId);
      const detail = await getItemDetail(db, seed.itemId);
      const autoLog = detail.logs.find((log) => log.kind === "node")!;
      const manual = await addLog(db, ctx.projectId, seed.itemId, { content: "手动记录" });

      await expect(updateLog(db, seed.itemId, autoLog.id, { content: "篡改" })).rejects.toMatchObject({
        code: "INVALID_STATE_TRANSITION",
      });
      await expect(deleteLog(db, seed.itemId, autoLog.id)).rejects.toMatchObject({
        code: "INVALID_STATE_TRANSITION",
      });
      await expect(deleteLog(db, seed.itemId, manual.id)).resolves.toMatchObject({ id: manual.id });
    });
  });

  it("列表附带方案进度 planTotal/planDone", async () => {
    const t = await createTestContext();
    const seed = await seedTree(t);
    const planId = firstPlan(seed).id;

    await t.inProject(async (db, ctx) => {
      await updatePlanNode(db, ctx.projectId, seed.itemId, planId, { done: true });
      const plain = await createItem(db, ctx.projectId, { title: "无方案事项" });

      const page = await listItemsPage(db, { sort: "updated" });
      const withTree = page.items.find((i) => i.id === seed.itemId)!;
      expect(withTree.planTotal).toBe(2);
      expect(withTree.planDone).toBe(1);
      const without = page.items.find((i) => i.id === plain.id)!;
      expect(without.planTotal).toBeUndefined();
    });
  });

  it("导出包含 planNodes 扁平表", async () => {
    const t = await createTestContext();
    const seed = await seedTree(t);
    await t.inProject(async (db) => {
      const payload = await exportAll(db);
      expect(payload.planNodes).toHaveLength(3);
      expect(payload.planNodes.every((n) => n.itemId === seed.itemId)).toBe(true);
    });
  });
});
