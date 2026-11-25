import type { ItemStatus, Priority, ReviewOutcome } from "@pdca/shared";

export const STATUS_TEXT: Record<ItemStatus, string> = {
  plan: "计划中",
  doing: "执行中",
  done: "已完成",
};

export const PRIORITY_TEXT: Record<Priority, string> = {
  1: "高",
  2: "中",
  3: "低",
};

export const OUTCOME_TEXT: Record<ReviewOutcome, string> = {
  carryOver: "顺延",
  continue: "继续",
  abandon: "放弃",
};
