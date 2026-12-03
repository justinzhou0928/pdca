import type {
  Action,
  Actor,
  Item,
  ItemStatus,
  Log,
  Priority,
  Review,
  ReviewOutcome,
} from "@pdca/shared";
import type { ActionRow, ItemRow, LogRow, ReviewRow } from "../db/pg/schema.js";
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
  };
}

export function toReview(row: ReviewRow, createdBy: Actor | null = null): Review {
  return {
    id: row.id,
    itemId: row.itemId,
    achieved: row.achieved,
    evidence: row.evidence,
    gap: row.gap,
    reason: row.reason,
    nextAction: row.nextAction,
    outcome: (row.outcome ?? null) as ReviewOutcome | null,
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
