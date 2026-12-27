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
  CreateWorklogInput,
  ExportPayload,
  ObjectiveActivityPage,
  ObjectiveDetail,
  ObjectiveSummary,
  ProjectDetail,
  ProjectMember,
  ProjectSummary,
  ProjectVisibility,
  ReorderWorkItemsInput,
  ReminderListResponse,
  TodayDashboard,
  UpdateObjectiveInput,
  UpdateWorkItemInput,
  WeeklyDashboard,
  WorkItem,
  WorkItemNode,
  WorkItemStatus,
  Worklog,
} from "@pdca/shared";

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

export function setCurrentProjectId(projectId: string | null): void {
  currentProjectId = projectId;
}

export function getCurrentProjectId(): string | null {
  return currentProjectId;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) headers.set("Content-Type", "application/json");
  if (currentProjectId) headers.set("X-Project-Id", currentProjectId);

  const response = await fetch(`/api${path}`, { ...init, headers });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event("pdca:unauthorized"));
    const body = payload as { error?: { code?: string; message?: string } } | null;
    const message =
      body?.error?.message ??
      (response.status >= 500 ? `接口没有返回数据（${response.status}）` : `请求失败（${response.status}）`);
    throw new ApiError(message, body?.error?.code ?? "UNKNOWN", response.status);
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

  update(id: string, input: { name?: string; visibility?: ProjectVisibility }): Promise<ProjectSummary> {
    return request<ProjectSummary>(`/projects/${id}`, { method: "PATCH", body: JSON.stringify(input) });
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
  list(params: { q?: string; status?: string } = {}): Promise<ObjectiveSummary[]> {
    return request<ObjectiveSummary[]>(`/objectives${queryString(params)}`);
  },

  create(input: CreateObjectiveInput): Promise<ObjectiveDetail> {
    return request<ObjectiveDetail>("/objectives", { method: "POST", body: JSON.stringify(input) });
  },

  get(id: number): Promise<ObjectiveDetail> {
    return request<ObjectiveDetail>(`/objectives/${id}`);
  },

  update(id: number, input: UpdateObjectiveInput): Promise<ObjectiveDetail> {
    return request<ObjectiveDetail>(`/objectives/${id}`, { method: "PATCH", body: JSON.stringify(input) });
  },

  reopen(id: number): Promise<ObjectiveDetail> {
    return request<ObjectiveDetail>(`/objectives/${id}/reopen`, { method: "POST" });
  },

  workTree(id: number): Promise<WorkItemNode[]> {
    return request<WorkItemNode[]>(`/objectives/${id}/work-items`);
  },

  createWorkItem(id: number, input: CreateWorkItemInput): Promise<WorkItem> {
    return request<WorkItem>(`/objectives/${id}/work-items`, {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  checkIns(id: number): Promise<CheckIn[]> {
    return request<CheckIn[]>(`/objectives/${id}/check-ins`);
  },

  submitCheckIn(id: number, input: CreateCheckInInput): Promise<CheckInResult> {
    return request<CheckInResult>(`/objectives/${id}/check-ins`, {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  activity(id: number): Promise<ObjectiveActivityPage> {
    return request<ObjectiveActivityPage>(`/objectives/${id}/activity`);
  },

  addComment(id: number, body: string): Promise<Comment> {
    return request<Comment>(`/objectives/${id}/comments`, {
      method: "POST",
      body: JSON.stringify({ body }),
    });
  },
};

export const workItemsApi = {
  list(params: { objectiveId?: number; status?: WorkItemStatus; q?: string } = {}): Promise<WorkItem[]> {
    return request<WorkItem[]>(`/work-items${queryString(params)}`);
  },

  create(input: CreateWorkItemInput & { objectiveId?: number | null }): Promise<WorkItem> {
    return request<WorkItem>("/work-items", { method: "POST", body: JSON.stringify(input) });
  },

  get(id: number): Promise<WorkItem> {
    return request<WorkItem>(`/work-items/${id}`);
  },

  update(id: number, input: UpdateWorkItemInput): Promise<WorkItem> {
    return request<WorkItem>(`/work-items/${id}`, { method: "PATCH", body: JSON.stringify(input) });
  },

  reorder(input: ReorderWorkItemsInput): Promise<void> {
    return request<void>("/work-items/reorder", { method: "POST", body: JSON.stringify(input) });
  },

  addWorklog(id: number, input: CreateWorklogInput): Promise<Worklog> {
    return request<Worklog>(`/work-items/${id}/worklogs`, {
      method: "POST",
      body: JSON.stringify(input),
    });
  },
};

export const dashboardApi = {
  today(): Promise<TodayDashboard> {
    return request<TodayDashboard>("/dashboard/today");
  },

  weekly(week?: string): Promise<WeeklyDashboard> {
    return request<WeeklyDashboard>(`/dashboard/weekly${queryString({ week })}`);
  },
};

export const calendarApi = {
  range(from: number, to: number, scope: CalendarScope = "mine"): Promise<CalendarResponse> {
    return request<CalendarResponse>(`/calendar${queryString({ from, to, scope })}`);
  },
};

export const remindersApi = {
  listDue(): Promise<ReminderListResponse> {
    return request<ReminderListResponse>("/reminders");
  },

  read(id: number): Promise<void> {
    return request<void>(`/reminders/${id}/read`, { method: "POST" });
  },

  snooze(id: number, minutes: number): Promise<{ id: number; remindAt: number }> {
    return request<{ id: number; remindAt: number }>(`/reminders/${id}/snooze`, {
      method: "POST",
      body: JSON.stringify({ minutes }),
    });
  },

  readAll(): Promise<void> {
    return request<void>("/reminders/read-all", { method: "POST" });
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
    return request<AdminProject>(`/admin/projects/${projectId}/${archived ? "archive" : "restore"}`, {
      method: "POST",
    });
  },

  transfer(projectId: string, email: string): Promise<AdminProject> {
    return request<AdminProject>(`/admin/projects/${projectId}/transfer`, {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  },
};

export async function downloadExport(): Promise<void> {
  const payload = await request<ExportPayload>("/export");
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
