/**
 * 跨端共享的领域类型。运行时工具集中在 time.ts，这里保持纯类型。
 */

export type ItemStatus = "plan" | "doing" | "done";
export type Priority = 1 | 2 | 3;

/** 业务记录的操作者快照；已删除账号的历史记录保留为空。 */
export interface Actor {
  id: string;
  name: string;
  email: string;
}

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
  createdBy: Actor | null;
  updatedBy: Actor | null;
  createdAt: number;
}

export type ReviewOutcome = "carryOver" | "continue" | "abandon";

/** Check：检查记录 */
export interface Review {
  id: number;
  itemId: number;
  achieved: boolean;
  /** 实际结果或证据，仅达成时填写 */
  evidence: string | null;
  gap: string | null;
  reason: string | null;
  nextAction: string | null;
  outcome: ReviewOutcome | null;
  createdBy: Actor | null;
  createdAt: number;
}

/** Act：改进项 */
export interface Action {
  id: number;
  reviewId: number;
  content: string;
  convertedToItemId: number | null;
  createdBy: Actor | null;
  updatedBy: Actor | null;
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
  unscheduled: Item[];
  counts: {
    overdue: number;
    dueToday: number;
    doing: number;
    unscheduled: number;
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

/** 本周闭环情况：计划、执行、检查、改进项回流四个环节的缺口 */
export interface ClosureSummary {
  period: { from: number; to: number };
  week: {
    planned: number;
    logs: number;
    reviews: number;
    achieved: number;
    /** 本周新沉淀的改进项数量 */
    actions: number;
  };
  needsClose: ClosureNeedsClose[];
  needsCloseCount: number;
  openActions: ClosureOpenAction[];
  openActionCount: number;
}

export interface WeeklyReviewEntry {
  review: Review;
  item: Item;
}

/** 周检查：把 Check 从事项层提升到周期层 */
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

/**
 * 戴明环四阶段的待办计数，供侧栏徽标使用。
 * plan = 计划中，doing = 执行中（也是可检查的数量），
 * done = 已完成未归档，archived = 已归档，
 * actionsOpen / actionsConverted = 改进项待转化 / 已转化。
 */
export interface StageCounts {
  plan: number;
  doing: number;
  /** 已进入检查队列的执行中事项（有执行记录，或已过截止时间） */
  reviewable: number;
  actionsOpen: number;
  actionsConverted: number;
}

/** 通用分页返回。nextCursor 为 null 表示没有下一页。 */
export interface PageResult<T> {
  items: T[];
  nextCursor: string | null;
}

/** 执行板条目：执行中事项加上过程信息。Do 看全部，Check 只看 reviewable。 */
export interface ExecutionEntry {
  item: Item;
  logCount: number;
  lastLogAt: number | null;
  overdue: boolean;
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
  /** 执行时间（Unix 毫秒）：补记过去做的事；省略记当前时间，不允许未来时间。 */
  createdAt?: number;
}

export interface SubmitReviewAchievedInput {
  achieved: true;
  /** Check 的核心：实际结果，不能只写“已完成”。 */
  evidence: string;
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
