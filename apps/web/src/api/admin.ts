export interface AdminOverview {
  users: number;
  projects: number;
  sharedProjects: number;
  archivedProjects: number;
}

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: string | null;
  projectCount: number;
  createdAt: number;
}

export interface AdminProject {
  id: string;
  name: string;
  ownerEmail: string;
  visibility: "private" | "shared";
  memberCount: number;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface AdminAudit {
  id: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  detail: unknown;
  createdAt: number;
}

async function adminFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) headers.set("Content-Type", "application/json");
  const res = await fetch(`/api/admin${path}`, { ...init, headers });
  const payload: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const error = payload as { error?: { message?: string } } | null;
    throw new Error(error?.error?.message ?? `管理接口返回 ${res.status}`);
  }
  return payload as T;
}

export const adminApi = {
  overview(): Promise<AdminOverview> {
    return adminFetch<AdminOverview>("/overview");
  },
  users(): Promise<AdminUser[]> {
    return adminFetch<AdminUser[]>("/users");
  },
  projects(): Promise<AdminProject[]> {
    return adminFetch<AdminProject[]>("/projects");
  },
  audit(): Promise<AdminAudit[]> {
    return adminFetch<AdminAudit[]>("/audit");
  },
  setArchived(id: string, archived: boolean): Promise<AdminProject> {
    return adminFetch<AdminProject>(`/projects/${id}/${archived ? "archive" : "restore"}`, {
      method: "POST",
    });
  },
  transfer(id: string, email: string): Promise<AdminProject> {
    return adminFetch<AdminProject>(`/projects/${id}/transfer`, {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  },
};