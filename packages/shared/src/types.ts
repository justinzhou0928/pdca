/**
 * 跨端共享的领域类型。前后端只共享类型，不共享运行时代码，
 * 因此该包可以只在编译期被引用。
 */

export const ITEM_STATUSES = ["plan", "doing", "done"] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

export const PRIORITY_VALUES = [1, 2, 3] as const;
export type Priority = (typeof PRIORITY_VALUES)[number];

/** Plan：事项本身 */
export interface Item {
  id: number;
  title: string;
  goal: string | null;
  status: ItemStatus;
  priority: Priority;
  dueAt: number | null;
  tags: string[];
  createdAt: number;
  updatedAt: number;
  archivedAt: number | null;
  carriedFromItemId: number | null;
}

export interface CarryOverTask {
  title: string;
  goal?: string | null;
  priority?: Priority;
}

/** Do：执行流水 */
export interface Log {
  id: number;
  itemId: number;
  content: string;
  minutes: number | null;
  createdAt: number;
}

export type ReviewOutcome = "carryOver" | "continue" | "abandon";

/** Check：复盘 */
export interface Review {
  id: number;
  itemId: number;
  achieved: boolean;
  gap: string | null;
  reason: string | null;
  nextAction: string | null;
  outcome: ReviewOutcome | null;
  createdAt: number;
}

/** Act：改进项 */
export interface Action {
  id: number;
  reviewId: number;
  content: string;
  convertedToItemId: number | null;
  createdAt: number;
}

/** 改进项带上来源事项，供列表页直接回链 */
export interface ActionWithSource extends Action {
  itemId: number;
  itemTitle: string;
}

export type ActionFilter = "open" | "converted" | "all";

export interface ItemDetail extends Item {
  logs: Log[];
  reviews: Review[];
  actions: Action[];
}

export interface TodayDashboard {
  date: string;
  overdue: Item[];
  dueToday: Item[];
  doing: Item[];
  counts: {
    overdue: number;
    dueToday: number;
    doing: number;
  };
}

export type ClosureReason = "overdue" | "noLog";

export interface ClosureNeedsClose {
  item: Item;
  reasons: ClosureReason[];
}

export interface ClosureOpenAction {
  id: number;
  content: string;
  createdAt: number;
  itemId: number;
  itemTitle: string;
}

/** 本周闭环情况：计划、执行、复盘、改进项回流四个环节的缺口 */
export interface ClosureSummary {
  period: { from: number; to: number };
  week: { planned: number; logs: number; reviews: number; achieved: number };
  needsClose: ClosureNeedsClose[];
  needsCloseCount: number;
  openActions: ClosureOpenAction[];
  openActionCount: number;
}

export interface WeeklyReviewEntry {
  review: Review;
  item: Item;
}

/** 周复盘：把 Check 从单条任务提升到周期层 */
export interface WeeklyDashboard {
  week: string;
  period: { from: number; to: number };
  counts: { planned: number; logs: number; reviews: number; achieved: number };
  reviews: WeeklyReviewEntry[];
  openActions: number;
}

export interface ExportPayload {
  exportedAt: string;
  items: Item[];
  logs: Log[];
  reviews: Review[];
  actions: Action[];
}

export interface CreateItemInput {
  title: string;
  goal?: string | null;
  priority?: Priority;
  dueAt?: number | null;
  tags?: string[];
}

export interface UpdateItemInput {
  title?: string;
  goal?: string | null;
  priority?: Priority;
  dueAt?: number | null;
  tags?: string[];
}

export interface CreateLogInput {
  content: string;
  minutes?: number | null;
}

export interface SubmitReviewAchievedInput {
  achieved: true;
  gap?: string | null;
  reason?: string | null;
  nextAction?: string | null;
}

export interface SubmitReviewUnmetInput {
  achieved: false;
  gap?: string | null;
  reason?: string | null;
  nextAction?: string | null;
  outcome: ReviewOutcome;
  dueAt?: number;
  tasks?: CarryOverTask[];
}

export type SubmitReviewInput = SubmitReviewAchievedInput | SubmitReviewUnmetInput;

export interface SubmitReviewResult {
  review: Review;
  item: Item;
  action: Action | null;
  carriedItems: Item[];
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
  };
}

export const STATUS_LABELS: Record<ItemStatus, string> = {
  plan: "计划中",
  doing: "进行中",
  done: "已完成",
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  1: "高",
  2: "中",
  3: "低",
};
