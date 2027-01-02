import type {
  AdminAuditEntry,
  AdminOverview,
  AdminProject,
  AdminUser,
  CalendarResponse,
  CalendarScope,
  CheckIn,
  CheckInResult,
  Comment,
  CreateCheckInInput,
  CreateObjectiveInput,
  CreateWorkItemInput,
  ExportPayload,
  ObjectiveActivityPage,
  ObjectiveDetail,
  ObjectiveSummary,
  OwnershipTransferInvitation,
  ProjectDetail,
  ProjectMember,
  ProjectSummary,
  ProjectVisibility,
  ReminderListResponse,
  RecurringSeriesDetail,
  RecurringSeriesMutation,
  TodayDashboard,
  UpdateObjectiveInput,
  UpdateRecurringSeriesInput,
  UpdateWorkItemInput,
  WeeklyDashboard,
  WorkItem,
  WorkItemNode,
  WorkItemStatus,
} from "@pdca/shared";
import i18n from "../i18n";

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

interface RequestContext {
  /** 项目作用域请求显式携带的当前项目；不再使用模块级可变全局。 */
  projectId: string;
}

let authEpoch = 0;

/** Bumped whenever the signed-in identity changes so late 401s cannot affect a newer session. */
export function currentAuthEpoch(): number {
  return authEpoch;
}

export function advanceAuthEpoch(): number {
  authEpoch += 1;
  return authEpoch;
}

export async function request<T>(
  path: string,
  init: RequestInit = {},
  context?: RequestContext,
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) headers.set("Content-Type", "application/json");
  headers.set("Accept-Language", i18n.resolvedLanguage ?? "en");
  if (context) headers.set("X-Project-Id", context.projectId);
  const epoch = authEpoch;

  let response: Response;
  try {
    response = await fetch(`/api${path}`, { ...init, headers });
  } catch (cause) {
    if (init.signal?.aborted) throw cause;
    throw new ApiError(i18n.t("errors.network"), "NETWORK_ERROR", 0);
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) {
      window.dispatchEvent(new CustomEvent("pdca:unauthorized", { detail: { epoch } }));
    }
    const body = payload as { error?: { code?: string; message?: string } } | null;
    const code = body?.error?.code ?? "UNKNOWN";
    const byCode: Record<string, string> = {
      VALIDATION_ERROR: "errors.badRequest",
      NOT_FOUND: "errors.notFound",
      UNAUTHORIZED: "errors.unauthorized",
      FORBIDDEN: "errors.forbidden",
      NO_PROJECT: "errors.noProject",
      CONFLICT: "errors.conflict",
      INVALID_STATE_TRANSITION: "errors.invalidTransition",
      INTERNAL_ERROR: "errors.internal",
    };
    const key = byCode[code];
    const localized = key ? i18n.t(key) : i18n.t("errors.response", { status: response.status });
    const message =
      i18n.resolvedLanguage === "zh-CN" && body?.error?.message ? body.error.message : localized;
    throw new ApiError(message, code, response.status);
  }
  return payload as T;
}

function queryString(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  }
  const suffix = search.toString();
  return suffix ? `?${suffix}` : "";
}

export const projectsApi = {
  list(): Promise<ProjectSummary[]> {
    return request<ProjectSummary[]>("/projects");
  },

  create(name: string): Promise<ProjectSummary> {
    return request<ProjectSummary>("/projects", { method: "POST", body: JSON.stringify({ name }) });
  },

  detail(id: string): Promise<ProjectDetail> {
    return request<ProjectDetail>(`/projects/${id}`);
  },

  update(
    id: string,
    input: { name?: string; visibility?: ProjectVisibility },
  ): Promise<ProjectSummary> {
    return request<ProjectSummary>(`/projects/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  },

  invite(id: string, email: string, role: "editor" | "viewer"): Promise<ProjectMember> {
    return request<ProjectMember>(`/projects/${id}/members`, {
      method: "POST",
      body: JSON.stringify({ email, role }),
    });
  },

  acceptInvite(token: string): Promise<ProjectDetail> {
    return request<ProjectDetail>("/invites/accept", {
      method: "POST",
      body: JSON.stringify({ token }),
    });
  },

  removeMember(id: string, memberId: string): Promise<void> {
    return request<void>(`/projects/${id}/members/${memberId}`, { method: "DELETE" });
  },
};

export const objectivesApi = {
  list(
    projectId: string,
    params: { q?: string; status?: string } = {},
  ): Promise<ObjectiveSummary[]> {
    return request<ObjectiveSummary[]>(`/objectives${queryString(params)}`, {}, { projectId });
  },

  create(projectId: string, input: CreateObjectiveInput): Promise<ObjectiveDetail> {
    return request<ObjectiveDetail>(
      "/objectives",
      { method: "POST", body: JSON.stringify(input) },
      { projectId },
    );
  },

  get(projectId: string, id: number): Promise<ObjectiveDetail> {
    return request<ObjectiveDetail>(`/objectives/${id}`, {}, { projectId });
  },

  update(projectId: string, id: number, input: UpdateObjectiveInput): Promise<ObjectiveDetail> {
    return request<ObjectiveDetail>(
      `/objectives/${id}`,
      { method: "PATCH", body: JSON.stringify(input) },
      { projectId },
    );
  },

  reopen(projectId: string, id: number): Promise<ObjectiveDetail> {
    return request<ObjectiveDetail>(`/objectives/${id}/reopen`, { method: "POST" }, { projectId });
  },

  workTree(projectId: string, id: number): Promise<WorkItemNode[]> {
    return request<WorkItemNode[]>(`/objectives/${id}/work-items`, {}, { projectId });
  },

  createWorkItem(projectId: string, id: number, input: CreateWorkItemInput): Promise<WorkItem> {
    return request<WorkItem>(
      `/objectives/${id}/work-items`,
      { method: "POST", body: JSON.stringify(input) },
      { projectId },
    );
  },

  checkIns(projectId: string, id: number): Promise<CheckIn[]> {
    return request<CheckIn[]>(`/objectives/${id}/check-ins`, {}, { projectId });
  },

  submitCheckIn(projectId: string, id: number, input: CreateCheckInInput): Promise<CheckInResult> {
    return request<CheckInResult>(
      `/objectives/${id}/check-ins`,
      { method: "POST", body: JSON.stringify(input) },
      { projectId },
    );
  },

  activity(projectId: string, id: number): Promise<ObjectiveActivityPage> {
    return request<ObjectiveActivityPage>(`/objectives/${id}/activity`, {}, { projectId });
  },

  addComment(projectId: string, id: number, body: string): Promise<Comment> {
    return request<Comment>(
      `/objectives/${id}/comments`,
      { method: "POST", body: JSON.stringify({ body }) },
      { projectId },
    );
  },
};

export const workItemsApi = {
  list(
    projectId: string,
    params: { objectiveId?: number; status?: WorkItemStatus; q?: string } = {},
  ): Promise<WorkItem[]> {
    return request<WorkItem[]>(`/work-items${queryString(params)}`, {}, { projectId });
  },

  create(
    projectId: string,
    input: CreateWorkItemInput & { objectiveId?: number | null },
  ): Promise<WorkItem> {
    return request<WorkItem>(
      "/work-items",
      { method: "POST", body: JSON.stringify(input) },
      { projectId },
    );
  },

  get(projectId: string, id: number): Promise<WorkItem> {
    return request<WorkItem>(`/work-items/${id}`, {}, { projectId });
  },

  update(projectId: string, id: number, input: UpdateWorkItemInput): Promise<WorkItem> {
    return request<WorkItem>(
      `/work-items/${id}`,
      { method: "PATCH", body: JSON.stringify(input) },
      { projectId },
    );
  },
};

export const recurringSeriesApi = {
  get(projectId: string, seriesId: string): Promise<RecurringSeriesDetail> {
    return request<RecurringSeriesDetail>(
      `/recurring-series/${encodeURIComponent(seriesId)}`,
      {},
      { projectId },
    );
  },

  update(
    projectId: string,
    seriesId: string,
    input: UpdateRecurringSeriesInput,
  ): Promise<RecurringSeriesMutation> {
    return request<RecurringSeriesMutation>(
      `/recurring-series/${encodeURIComponent(seriesId)}`,
      { method: "PATCH", body: JSON.stringify(input) },
      { projectId },
    );
  },

  stop(projectId: string, seriesId: string): Promise<RecurringSeriesMutation> {
    return request<RecurringSeriesMutation>(
      `/recurring-series/${encodeURIComponent(seriesId)}/stop`,
      { method: "POST" },
      { projectId },
    );
  },
};

export const dashboardApi = {
  today(projectId: string): Promise<TodayDashboard> {
    return request<TodayDashboard>("/dashboard/today", {}, { projectId });
  },

  weekly(projectId: string, week?: string): Promise<WeeklyDashboard> {
    return request<WeeklyDashboard>(`/dashboard/weekly${queryString({ week })}`, {}, { projectId });
  },
};

export const calendarApi = {
  range(
    projectId: string,
    from: number,
    to: number,
    scope: CalendarScope = "mine",
  ): Promise<CalendarResponse> {
    return request<CalendarResponse>(
      `/calendar${queryString({ from, to, scope })}`,
      {},
      { projectId },
    );
  },
};

export const remindersApi = {
  listDue(projectId: string): Promise<ReminderListResponse> {
    return request<ReminderListResponse>("/reminders", {}, { projectId });
  },

  read(projectId: string, id: number): Promise<void> {
    return request<void>(`/reminders/${id}/read`, { method: "POST" }, { projectId });
  },

  snooze(
    projectId: string,
    id: number,
    minutes: number,
  ): Promise<{ id: number; remindAt: number }> {
    return request<{ id: number; remindAt: number }>(
      `/reminders/${id}/snooze`,
      { method: "POST", body: JSON.stringify({ minutes }) },
      { projectId },
    );
  },

  readAll(projectId: string): Promise<void> {
    return request<void>("/reminders/read-all", { method: "POST" }, { projectId });
  },
};

export const adminApi = {
  overview(): Promise<AdminOverview> {
    return request<AdminOverview>("/admin/overview");
  },

  users(): Promise<AdminUser[]> {
    return request<AdminUser[]>("/admin/users");
  },

  projects(): Promise<AdminProject[]> {
    return request<AdminProject[]>("/admin/projects");
  },

  audit(): Promise<AdminAuditEntry[]> {
    return request<AdminAuditEntry[]>("/admin/audit");
  },

  setArchived(projectId: string, archived: boolean): Promise<AdminProject> {
    return request<AdminProject>(
      `/admin/projects/${projectId}/${archived ? "archive" : "restore"}`,
      {
        method: "POST",
      },
    );
  },

  requestTransfer(projectId: string, userId: string): Promise<OwnershipTransferInvitation> {
    return request<OwnershipTransferInvitation>(`/admin/projects/${projectId}/transfer-request`, {
      method: "POST",
      body: JSON.stringify({ userId }),
    });
  },
};

export const transfersApi = {
  /** 目标账号确认所有权转移；该接口跨项目，不需要当前项目请求头。 */
  accept(token: string): Promise<{ projectId: string }> {
    return request<{ projectId: string }>("/transfers/accept", {
      method: "POST",
      body: JSON.stringify({ token }),
    });
  },
};

export async function downloadExport(projectId: string): Promise<void> {
  const payload = await request<ExportPayload>("/export", {}, { projectId });
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `pdca-export-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
