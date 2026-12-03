export type ProjectRole = "owner" | "editor" | "viewer";
export type ProjectVisibility = "private" | "shared";

export interface ProjectSummary {
  id: string;
  name: string;
  visibility: ProjectVisibility;
  role: ProjectRole;
  ownerId: string;
  memberCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface ProjectMember {
  id: string;
  email: string;
  role: ProjectRole;
  userId: string | null;
  createdAt: number;
}

export interface ProjectDetail {
  project: ProjectSummary;
  members: ProjectMember[];
}

async function projectFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) headers.set("Content-Type", "application/json");
  const res = await fetch(`/api/projects${path}`, { ...init, headers });
  const payload: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const error = payload as { error?: { message?: string } } | null;
    throw new Error(error?.error?.message ?? `项目接口返回 ${res.status}`);
  }
  return payload as T;
}

export const projectsApi = {
  list(): Promise<ProjectSummary[]> {
    return projectFetch<ProjectSummary[]>("");
  },

  create(name: string): Promise<ProjectSummary> {
    return projectFetch<ProjectSummary>("", { method: "POST", body: JSON.stringify({ name }) });
  },

  detail(id: string): Promise<ProjectDetail> {
    return projectFetch<ProjectDetail>(`/${id}`);
  },

  update(id: string, input: { name?: string; visibility?: ProjectVisibility }): Promise<ProjectSummary> {
    return projectFetch<ProjectSummary>(`/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  },

  invite(id: string, email: string, role: "editor" | "viewer"): Promise<ProjectMember> {
    return projectFetch<ProjectMember>(`/${id}/members`, {
      method: "POST",
      body: JSON.stringify({ email, role }),
    });
  },

  removeMember(id: string, memberId: string): Promise<void> {
    return projectFetch<void>(`/${id}/members/${memberId}`, { method: "DELETE" });
  },
};