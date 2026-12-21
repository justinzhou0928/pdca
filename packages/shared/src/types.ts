/**
 * 跨端共享的领域类型。运行时工具集中在 time.ts，这里保持纯类型。
 */

export type ItemStatus = "plan" | "doing" | "done";
export type Priority = 1 | 2 | 3;

/** 执行记录来源：manual=人工填写；node=方案/节点变化的自动留痕（不可编辑删除） */
export type LogKind = "manual" | "node";

/** 方案树的层级：node=节点（主标题，完成态由子方案推导）；plan=方案（可勾选条目） */
export type PlanNodeKind = "node" | "plan";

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
  /** 方案总数/已完成数（仅列表接口附带，节点不计入） */
  planTotal?: number;
  planDone?: number;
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
  kind: LogKind;
  planNodeId: number | null;
}

/** Check：检查记录 */
export interface Review {
  id: number;
  itemId: number;
  achieved: boolean;
  evidence: string | null;
  nextAction: string | null;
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
  planNodes: PlanNode[];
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

/** P：方案树节点。节点行的 done 为推导值（全部子方案完成）；点节点复选框=批量开关。 */
export interface PlanNode {
  id: number;
  itemId: number;
  parentId: number | null;
  kind: PlanNodeKind;
  title: string;
  position: number;
  done: boolean;
  doneAt: number | null;
  createdBy: Actor | null;
  updatedBy: Actor | null;
  createdAt: number;
  updatedAt: number;
  /** 仅节点行携带，按 position 升序 */
  children?: PlanNode[];
}

export interface CreatePlanNodeInput {
  kind: PlanNodeKind;
  /** kind=plan 时必填，指向所属节点 */
  parentId?: number | null;
  title: string;
}

export interface UpdatePlanNodeInput {
  title?: string;
  done?: boolean;
}

export interface ReorderPlanNodesInput {
  /** null=重排节点层；非空=重排该节点下的方案 */
  parentId: number | null;
  orderedIds: number[];
}

/** 方案树写操作统一返回：最新整树 + 本次自动生成的执行记录 */
export interface PlanMutationResult {
  tree: PlanNode[];
  logs: Log[];
}

export interface SubmitReviewInput {
  achieved: boolean;
  /** Check 的核心：实际结果，达成和未达成都要填写。 */
  evidence: string;
  nextAction?: string | null;
}

export interface SubmitReviewResult {
  review: Review;
  item: Item;
  action: Action | null;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
  };
}
