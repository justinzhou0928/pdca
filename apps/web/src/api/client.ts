import type {
  Action,
  ActionFilter,
  ActionWithSource,
  ApiErrorPayload,
  ClosureSummary,
  CreateItemInput,
  CreateLogInput,
  CreatePlanNodeInput,
  ExportPayload,
  ExecutionEntry,
  Item,
  ItemDetail,
  ItemStatus,
  Log,
  PageResult,
  PlanMutationResult,
  PlanNode,
  ReorderPlanNodesInput,
  StageCounts,
  SubmitReviewInput,
  SubmitReviewResult,
  TodayDashboard,
  UpdateItemInput,
  UpdatePlanNodeInput,
  WeeklyDashboard,
} from "@pdca/shared";

export interface ListItemsParams {
  status?: ItemStatus;
  tag?: string;
  q?: string;
  priority?: 1 | 2 | 3;
  sort?: "updated" | "due" | "priority";
  from?: number;
  to?: number;
  archived?: "exclude" | "include" | "only";
  limit?: number;
  cursor?: string;
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

let currentProjectId: string | null = null;

/** 由项目切换器设置；业务请求统一带项目上下文。 */
export function setCurrentProjectId(projectId: string | null): void {
  currentProjectId = projectId;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) headers.set("Content-Type", "application/json");
  if (currentProjectId) headers.set("X-Project-Id", currentProjectId);

  const response = await fetch(`/api${path}`, { ...init, headers });
  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    if (response.status === 401) {
      // 会话过期/未登录：通知 AuthProvider 刷新，路由守卫会回到登录页
      window.dispatchEvent(new Event("pdca:unauthorized"));
    }
    const errorBody = payload as ApiErrorPayload | null;
    const fallbackMessage =
      payload === null && response.status >= 500
        ? `接口没有返回数据（${response.status}）。API 可能未启动，运行 npm run dev 后重试。`
        : `请求失败（${response.status}）`;

    throw new ApiError(
      errorBody?.error?.message ?? fallbackMessage,
      errorBody?.error?.code ?? "UNKNOWN",
      response.status,
    );
  }

  return payload as T;
}

export const api = {
  stages(): Promise<StageCounts> {
    return request<StageCounts>("/dashboard/stages");
  },

  checkQueue(): Promise<ExecutionEntry[]> {
    return request<ExecutionEntry[]>("/dashboard/check-queue");
  },

  today(): Promise<TodayDashboard> {
    return request<TodayDashboard>("/dashboard/today");
  },

  closure(): Promise<ClosureSummary> {
    return request<ClosureSummary>("/dashboard/closure");
  },

  weekly(week?: string): Promise<WeeklyDashboard> {
    const suffix = week ? `?week=${encodeURIComponent(week)}` : "";
    return request<WeeklyDashboard>(`/dashboard/weekly${suffix}`);
  },

  item(id: number): Promise<ItemDetail> {
    return request<ItemDetail>(`/items/${id}`);
  },

  createItem(input: CreateItemInput): Promise<Item> {
    return request<Item>("/items", { method: "POST", body: JSON.stringify(input) });
  },

  listItemsPage(params: ListItemsParams = {}): Promise<PageResult<Item>> {
    const search = new URLSearchParams();
    if (params.status) search.set("status", params.status);
    if (params.tag) search.set("tag", params.tag);
    if (params.q) search.set("q", params.q);
    if (params.priority !== undefined) search.set("priority", String(params.priority));
    if (params.sort) search.set("sort", params.sort);
    if (params.from !== undefined) search.set("from", String(params.from));
    if (params.to !== undefined) search.set("to", String(params.to));
    if (params.archived) search.set("archived", params.archived);
    if (params.limit !== undefined) search.set("limit", String(params.limit));
    if (params.cursor) search.set("cursor", params.cursor);

    const suffix = search.toString();
    return request<PageResult<Item>>(`/items${suffix ? `?${suffix}` : ""}`);
  },

  updateItem(id: number, input: UpdateItemInput): Promise<Item> {
    return request<Item>(`/items/${id}`, { method: "PATCH", body: JSON.stringify(input) });
  },

  actionsPage(
    filter: ActionFilter,
    cursor?: string | null,
  ): Promise<PageResult<ActionWithSource>> {
    const search = new URLSearchParams({ filter });
    if (cursor) search.set("cursor", cursor);
    return request<PageResult<ActionWithSource>>(`/actions?${search.toString()}`);
  },

  convertAction(id: number): Promise<{ action: Action; item: Item }> {
    return request<{ action: Action; item: Item }>(`/actions/${id}/convert`, {
      method: "POST",
    });
  },

  startItem(id: number): Promise<Item> {
    return request<Item>(`/items/${id}/start`, { method: "POST" });
  },

  archiveItem(id: number): Promise<Item> {
    return request<Item>(`/items/${id}/archive`, { method: "POST" });
  },

  restoreItem(id: number): Promise<Item> {
    return request<Item>(`/items/${id}/restore`, { method: "POST" });
  },

  addLog(itemId: number, input: CreateLogInput): Promise<Log> {
    return request<Log>(`/items/${itemId}/logs`, {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  updateLog(
    itemId: number,
    logId: number,
    input: { content?: string; minutes?: number | null; createdAt?: number },
  ): Promise<Log> {
    return request<Log>(`/items/${itemId}/logs/${logId}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  },

  deleteLog(itemId: number, logId: number): Promise<{ id: number }> {
    return request<{ id: number }>(`/items/${itemId}/logs/${logId}`, { method: "DELETE" });
  },

  submitReview(itemId: number, input: SubmitReviewInput): Promise<SubmitReviewResult> {
    return request<SubmitReviewResult>(`/items/${itemId}/reviews`, {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  planTree(itemId: number): Promise<PlanNode[]> {
    return request<PlanNode[]>(`/items/${itemId}/plan-tree`);
  },

  createPlanNode(itemId: number, input: CreatePlanNodeInput): Promise<PlanMutationResult> {
    return request<PlanMutationResult>(`/items/${itemId}/plan-nodes`, {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  updatePlanNode(
    itemId: number,
    nodeId: number,
    input: UpdatePlanNodeInput,
  ): Promise<PlanMutationResult> {
    return request<PlanMutationResult>(`/items/${itemId}/plan-nodes/${nodeId}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  },

  deletePlanNode(itemId: number, nodeId: number): Promise<PlanMutationResult> {
    return request<PlanMutationResult>(`/items/${itemId}/plan-nodes/${nodeId}`, {
      method: "DELETE",
    });
  },

  reorderPlanNodes(itemId: number, input: ReorderPlanNodesInput): Promise<PlanMutationResult> {
    return request<PlanMutationResult>(`/items/${itemId}/plan-nodes/reorder`, {
      method: "POST",
      body: JSON.stringify(input),
    });
  },
};

async function fetchExport(): Promise<ExportPayload> {
  return request<ExportPayload>("/export");
}

export async function downloadExport(): Promise<void> {
  const payload = await fetchExport();
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  const stamp = new Date().toISOString().slice(0, 10);
  anchor.href = url;
  anchor.download = `pdca-export-${stamp}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
