import type { ItemStatus, Priority } from "@pdca/shared";

export const STATUS_TEXT: Record<ItemStatus, string> = {
  plan: "计划中",
  doing: "进行中",
  done: "已完成",
};

export const PRIORITY_TEXT: Record<Priority, string> = {
  1: "高",
  2: "中",
  3: "低",
};
