import type {
  Action,
  Actor,
  Item,
  ItemStatus,
  Log,
  PlanNode,
  Priority,
  Review,
} from "@pdca/shared";
import type { ActionRow, ItemRow, LogRow, PlanNodeRow, ReviewRow } from "../db/pg/schema.js";
import { invalidTransition } from "./errors.js";

function toTags(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((tag): tag is string => typeof tag === "string") : [];
}

function toItemStatus(value: string): ItemStatus {
  switch (value) {
    case "plan":
    case "doing":
    case "done":
      return value;
    default:
      throw invalidTransition(`未知的事项状态：${value}`);
  }
}

function toPriority(value: number): Priority {
  if (value === 1 || value === 2 || value === 3) return value;
  return 2;
}

function toMs(value: Date | null): number | null {
  return value === null ? null : value.getTime();
}

export function toItem(row: ItemRow): Item {
  return {
    id: row.id,
    title: row.title,
    goal: row.goal,
    status: toItemStatus(row.status),
    priority: toPriority(row.priority),
    dueAt: toMs(row.dueAt),
    tags: toTags(row.tags),
    createdAt: row.createdAt.getTime(),
    updatedAt: row.updatedAt.getTime(),
    archivedAt: toMs(row.archivedAt),
    carriedFromItemId: row.carriedFromItemId,
  };
}

export function toLog(
  row: LogRow,
  createdBy: Actor | null = null,
  updatedBy: Actor | null = null,
): Log {
  return {
    id: row.id,
    itemId: row.itemId,
    content: row.content,
    minutes: row.minutes,
    createdBy,
    updatedBy,
    createdAt: row.createdAt.getTime(),
    kind: row.kind,
    planNodeId: row.planNodeId,
  };
}

/** 方案行直接映射；节点行的 done 由调用方按子方案推导后覆盖。 */
export function toPlanNode(
  row: PlanNodeRow,
  createdBy: Actor | null = null,
  updatedBy: Actor | null = null,
): PlanNode {
  return {
    id: row.id,
    itemId: row.itemId,
    parentId: row.parentId,
    kind: row.kind,
    title: row.title,
    position: row.position,
    done: row.done,
    doneAt: toMs(row.doneAt),
    createdBy,
    updatedBy,
    createdAt: row.createdAt.getTime(),
    updatedAt: row.updatedAt.getTime(),
  };
}

/**
 * 把扁平行组装为两级树（按 position,id 升序）。
 * 节点 done = 有子方案且全部完成；节点 doneAt 不携带（推导态无单次完成时间）。
 */
export function assemblePlanTree(flat: PlanNode[]): PlanNode[] {
  const nodeById = new Map<number, PlanNode & { children: PlanNode[] }>();
  const order: number[] = [];
  const orphanPass = new Map<number, PlanNode[]>();

  for (const row of flat) {
    if (row.kind === "node") {
      nodeById.set(row.id, { ...row, done: false, doneAt: null, children: [] });
      order.push(row.id);
      continue;
    }
    if (row.parentId === null) continue;
    const existing = nodeById.get(row.parentId);
    if (existing) existing.children.push(row);
    else {
      const bucket = orphanPass.get(row.parentId);
      if (bucket) bucket.push(row);
      else orphanPass.set(row.parentId, [row]);
    }
  }

  // 第二趟：节点行在扁平行里可能排在子方案之后（position 交叉），补挂。
  for (const [parentId, bucket] of orphanPass) {
    nodeById.get(parentId)?.children.push(...bucket);
  }

  return order.map((id) => {
    const node = nodeById.get(id) as PlanNode & { children: PlanNode[] };
    return {
      ...node,
      children: node.children.sort((a, b) => a.position - b.position || a.id - b.id),
      done: node.children.length > 0 && node.children.every((child) => child.done),
    };
  });
}

export function toReview(row: ReviewRow, createdBy: Actor | null = null): Review {
  return {
    id: row.id,
    itemId: row.itemId,
    achieved: row.achieved,
    evidence: row.evidence,
    nextAction: row.nextAction,
    createdBy,
    createdAt: row.createdAt.getTime(),
  };
}

export function toAction(
  row: ActionRow,
  createdBy: Actor | null = null,
  updatedBy: Actor | null = null,
): Action {
  return {
    id: row.id,
    reviewId: row.reviewId,
    content: row.content,
    convertedToItemId: row.convertedToItemId,
    createdBy,
    updatedBy,
    createdAt: row.createdAt.getTime(),
  };
}

/** pg 的 count() 经 node-postgres 返回字符串，统一转数字。 */
export function countOf(row: { n: unknown } | undefined): number {
  if (!row || row.n === null || row.n === undefined) return 0;
  const value = Number(row.n);
  return Number.isFinite(value) ? value : 0;
}
