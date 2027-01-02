import type { SetStateAction } from "react";
import type { WorkItemNode } from "@pdca/shared";

/** 工作拆解的两种呈现：白板（结构图）与稿纸（可滚动的清单）。 */
export type WorkView = "board" | "list";

/** 白板阈值与尺寸：按实测（最大目标 15 条任务）留一倍余量。 */
export const WORK_BOARD = {
  compactAfter: 24,
  listAfter: 40,
  foldAt: 6,
  foldShow: 4,
  minLane: 240,
  maxLane: 340,
  gap: 14,
  pad: 20,
  stageTop: 124,
  rootTop: 16,
  rootWidth: 340,
  rootHeight: 78,
} as const;

/** 点一下翻转 Set 里某个 id（折叠状态、展示已完成用）。 */
export function toggleIn(setter: (value: SetStateAction<Set<number>>) => void, id: number): void {
  setter((previous) => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
}

/** id → 节点，供 React Flow 的自定义节点回查数据。 */
export function indexItems(nodes: WorkItemNode[]): Map<number, WorkItemNode> {
  const byId = new Map<number, WorkItemNode>();
  const walk = (list: WorkItemNode[]): void => {
    for (const node of list) {
      byId.set(node.id, node);
      walk(node.children);
    }
  };
  walk(nodes);
  return byId;
}

export function countItems(nodes: WorkItemNode[]): number {
  let total = 0;
  for (const node of nodes) total += 1 + countItems(node.children);
  return total;
}

export function countDone(nodes: WorkItemNode[]): number {
  let done = 0;
  for (const node of nodes) {
    if (node.status === "done") done += 1;
    done += countDone(node.children);
  }
  return done;
}

export function hasOpen(nodes: WorkItemNode[]): boolean {
  return nodes.some(
    (node) => (node.status !== "done" && node.status !== "cancelled") || hasOpen(node.children),
  );
}

/** 任务一多默认切稿纸，白板仍可手动切回来。 */
export function defaultWorkView(total: number): WorkView {
  return total > WORK_BOARD.listAfter ? "list" : "board";
}

export function isCompact(total: number): boolean {
  return total > WORK_BOARD.compactAfter;
}

/** 隐藏已完成时的可见子任务（保持原顺序）。 */
export function visibleChildren(children: WorkItemNode[], hideDone: boolean): WorkItemNode[] {
  return hideDone ? children.filter((child) => child.status !== "done") : children;
}

export interface BoardLayout {
  colW: number;
  totalW: number;
  contentW: number;
  centers: number[];
}

/** 列宽夹在 240–340：≤4 列一屏铺开，更多列横向滚动，不缩字。 */
export function layoutBoard(width: number, lanes: number): BoardLayout {
  const inner = Math.max(0, width - WORK_BOARD.pad * 2);
  const raw = lanes > 0 ? Math.floor((inner - WORK_BOARD.gap * (lanes - 1)) / lanes) : inner;
  const colW = Math.min(WORK_BOARD.maxLane, Math.max(WORK_BOARD.minLane, raw));
  const totalW = lanes * colW + WORK_BOARD.gap * Math.max(0, lanes - 1);
  const contentW = Math.max(width, totalW + WORK_BOARD.pad * 2);
  const startX = (contentW - totalW) / 2;
  const centers = Array.from(
    { length: lanes },
    (_, index) => startX + colW / 2 + index * (colW + WORK_BOARD.gap),
  );
  return { colW, totalW, contentW, centers };
}

/** 聚焦单个阶段：一列铺满画板，标题一行放得下。 */
export function focusedLayout(width: number): BoardLayout {
  const colW = Math.max(WORK_BOARD.minLane, width - WORK_BOARD.pad * 2);
  return { colW, totalW: colW, contentW: width, centers: [] };
}

/**
 * 「隐藏已完成」时只拖看得见的那些：把它们的新顺序写回各自槽位，其余保持不动。
 * reorder 接口要求覆盖同一层全部任务，所以要还原成完整列表。
 */
export function mergeReorderedIds(
  all: number[],
  visible: number[],
  nextVisible: number[],
): number[] {
  const slots: number[] = [];
  all.forEach((id, index) => {
    if (visible.includes(id)) slots.push(index);
  });
  if (slots.length !== nextVisible.length) return all;
  const merged = [...all];
  slots.forEach((slot, position) => {
    merged[slot] = nextVisible[position]!;
  });
  return merged;
}

/** 拖动后把可见顺序改成「移到 targetId 之前」；targetId 为 null 表示放到可见末尾。 */
export function moveVisibleId(
  visible: number[],
  draggedId: number,
  targetId: number | null,
): number[] {
  const rest = visible.filter((id) => id !== draggedId);
  if (targetId == null) return [...rest, draggedId];
  const index = rest.indexOf(targetId);
  if (index < 0) return visible;
  return [...rest.slice(0, index), draggedId, ...rest.slice(index)];
}
