import { describe, expect, it } from "vitest";
import type { WorkItemNode, WorkItemStatus } from "@pdca/shared";
import {
  countDone,
  countItems,
  defaultWorkView,
  focusedLayout,
  hasOpen,
  isCompact,
  layoutBoard,
  mergeReorderedIds,
  moveVisibleId,
  visibleChildren,
  WORK_BOARD,
} from "./workBoard";

function node(id: number, status: WorkItemStatus, children: WorkItemNode[] = []): WorkItemNode {
  return { id, title: `任务 ${id}`, status, parentId: null, children } as unknown as WorkItemNode;
}

describe("workBoard 纯逻辑", () => {
  const tree = [node(1, "todo", [node(2, "done"), node(3, "doing")]), node(4, "done")];

  it("统计任务数 / 完成数 / 是否还有未完成", () => {
    expect(countItems(tree)).toBe(4);
    expect(countDone(tree)).toBe(2);
    expect(hasOpen(tree)).toBe(true);
    expect(hasOpen([node(1, "done"), node(2, "cancelled")])).toBe(false);
  });

  it("任务少用白板、超过 40 条默认稿纸；超过 24 条进入紧凑", () => {
    expect(defaultWorkView(15)).toBe("board");
    expect(defaultWorkView(WORK_BOARD.listAfter)).toBe("board");
    expect(defaultWorkView(WORK_BOARD.listAfter + 1)).toBe("list");
    expect(isCompact(24)).toBe(false);
    expect(isCompact(25)).toBe(true);
  });

  it("列宽夹在 240–340：4 列铺满、2 列居中、5 列横向溢出", () => {
    const four = layoutBoard(1148, 4);
    expect(four.colW).toBe(266);
    expect(four.contentW).toBe(1148);
    expect(four.centers).toEqual([154, 434, 714, 994]);

    const two = layoutBoard(1148, 2);
    expect(two.colW).toBe(340);
    expect(two.centers).toEqual([397, 751]);

    const five = layoutBoard(1148, 5);
    expect(five.colW).toBe(240);
    expect(five.contentW).toBe(1296);
    expect(five.centers).toEqual([140, 394, 648, 902, 1156]);
  });

  it("聚焦单阶段时一列铺满", () => {
    const one = focusedLayout(1148);
    expect(one.colW).toBe(1108);
    expect(one.contentW).toBe(1148);
  });

  it("隐藏已完成只过滤 done", () => {
    const children = tree[0]!.children;
    expect(visibleChildren(children, true).map((item) => item.id)).toEqual([3]);
    expect(visibleChildren(children, false)).toHaveLength(2);
  });

  it("拖拽时把可见顺序映射回全部兄弟任务", () => {
    expect(moveVisibleId([1, 2, 3], 3, 1)).toEqual([3, 1, 2]);
    expect(moveVisibleId([1, 2, 3], 2, null)).toEqual([1, 3, 2]);
    expect(mergeReorderedIds([1, 2, 3], [1, 3], [3, 1])).toEqual([3, 2, 1]);
    expect(mergeReorderedIds([1, 2, 3, 4], [1, 3, 4], [4, 1, 3])).toEqual([4, 2, 1, 3]);
    expect(mergeReorderedIds([1, 2], [1, 2], [1])).toEqual([1, 2]);
  });
});
