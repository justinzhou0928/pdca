import { describe, expect, it } from "vitest";
import type { WorkItemNode, WorkItemStatus } from "@pdca/shared";
import { buildBoardGraph, type BoardGraphInput } from "./workBoardGraph";

function node(id: number, status: WorkItemStatus, children: WorkItemNode[] = []): WorkItemNode {
  return { id, title: `任务 ${id}`, status, parentId: null, children } as unknown as WorkItemNode;
}

const base: BoardGraphInput = {
  width: 1148,
  compact: false,
  hideDone: false,
  doneShown: new Set(),
  collapsed: new Set(),
  expanded: new Set(),
  focusId: null,
  canCreate: false,
  canUpdate: true,
  objective: { title: "测试目标", status: "on_track", done: 1, total: 3 },
};

const tree = [node(1, "todo", [node(2, "todo"), node(3, "done")]), node(4, "todo")];

describe("buildBoardGraph", () => {
  it("目标 → 阶段 → 子任务：节点坐标、边与可见列表", () => {
    const graph = buildBoardGraph(tree, base);
    expect(graph.nodes.find((item) => item.id === "objective")!.position).toEqual({
      x: 1148 / 2 - 170,
      y: 16,
    });
    expect(graph.nodes.find((item) => item.id === "stage:1")!.position).toEqual({ x: 227, y: 124 });
    expect(graph.nodes.find((item) => item.id === "task:2")!.position).toEqual({ x: 227, y: 198 });
    expect(graph.nodes.find((item) => item.id === "task:3")!.position).toEqual({ x: 227, y: 264 });
    expect(graph.nodes.find((item) => item.id === "task:4")!.position).toEqual({ x: 581, y: 124 });
    expect(graph.edges.map((edge) => `${edge.source}->${edge.target}`)).toEqual([
      "objective->stage:1",
      "stage:1->task:2",
      "stage:1->task:3",
      "objective->task:4",
    ]);
    expect(graph.edges.find((edge) => edge.target === "task:4")!.targetHandle).toBe("top");
    expect(graph.edges.find((edge) => edge.target === "task:2")!.targetHandle).toBe("left");
    expect(graph.visible).toEqual({ 1: [2, 3] });
  });

  it("隐藏已完成：只铺未完成，并出现「已完成 N」操作节点", () => {
    const graph = buildBoardGraph(tree, { ...base, hideDone: true });
    expect(graph.visible).toEqual({ 1: [2] });
    expect(graph.nodes.some((item) => item.id === "task:3")).toBe(false);
    expect(graph.nodes.find((item) => item.id === "action:done:1")!.data).toMatchObject({
      kind: "done",
      count: 1,
    });
  });

  it("折叠阶段：子任务不画，只留阶段卡", () => {
    const graph = buildBoardGraph(tree, { ...base, collapsed: new Set([1]) });
    expect(graph.nodes.some((item) => item.id === "stage:1")).toBe(true);
    expect(graph.nodes.some((item) => item.id === "task:2")).toBe(false);
    expect(graph.visible[1]).toBeUndefined();
    expect(graph.edges.map((edge) => edge.id)).toEqual(["e-objective-1", "e-objective-4"]);
  });

  it("超过 6 条折成 4 条 + 还有 N 条；紧凑模式节点更矮", () => {
    const seven = [
      node(
        1,
        "todo",
        Array.from({ length: 7 }, (_, i) => node(10 + i, "todo")),
      ),
    ];
    const graph = buildBoardGraph(seven, base);
    expect(graph.visible[1]).toEqual([10, 11, 12, 13]);
    expect(graph.nodes.some((item) => item.id === "task:14")).toBe(false);
    expect(graph.nodes.find((item) => item.id === "action:more:1")!.data).toMatchObject({
      kind: "more",
      count: 3,
    });
    const compact = buildBoardGraph(seven, { ...base, compact: true });
    expect(compact.nodes.find((item) => item.id === "task:11")!.position.y).toBe(198 + 46 + 8);
  });

  it("聚焦阶段：不画根节点与连线，单列铺满", () => {
    const graph = buildBoardGraph(tree, { ...base, focusId: 1 });
    expect(graph.nodes.some((item) => item.id === "objective")).toBe(false);
    expect(graph.edges).toHaveLength(0);
    expect(graph.nodes.find((item) => item.id === "stage:1")!.style).toEqual({ width: 1108 });
    expect(graph.nodes.find((item) => item.id === "stage:1")!.position).toEqual({ x: 20, y: 8 });
  });
});
