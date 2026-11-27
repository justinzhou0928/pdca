/** Better Auth 客户端封装：直接调 /api/auth/*，不引入额外 SDK。 */

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string | null;
}

interface AuthResponse<T> {
  ok: boolean;
  status: number;
  data: T | null;
  message: string | null;
}

async function authFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<AuthResponse<T>> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) headers.set("Content-Type", "application/json");
  headers.set("Accept", "application/json");

  const res = await fetch(`/api/auth${path}`, { ...init, headers });
  const payload: unknown = await res.json().catch(() => null);

  const record = payload as Record<string, unknown> | null;
  const err = record?.error as { message?: string } | undefined;
  // Better Auth 的错误是扁平结构 { message, code }，不是 { error: {...} }
  const flat = record as { message?: string; code?: string } | null;

  if (!res.ok) {
    let message = err?.message ?? flat?.message ?? `认证服务返回 ${res.status}`;
    if (flat?.code === "INVALID_ORIGIN") {
      message = "当前访问地址未被服务端信任，请改用正确地址访问，或联系管理员将该地址加入信任列表";
    }
    return {
      ok: false,
      status: res.status,
      data: null,
      message,
    };
  }

  if (record && "error" in record && record.error) {
    return {
      ok: false,
      status: res.status,
      data: null,
      message: err?.message ?? "认证失败",
    };
  }

  return { ok: true, status: res.status, data: (payload ?? null) as T | null, message: null };
}

async function adminApiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<AuthResponse<T>> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) headers.set("Content-Type", "application/json");
  headers.set("Accept", "application/json");

  const res = await fetch(`/api${path}`, { ...init, headers });
  const payload: unknown = await res.json().catch(() => null);
  const record = payload as { error?: { message?: string } } | null;

  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      data: null,
      message: record?.error?.message ?? `服务返回 ${res.status}`,
    };
  }
  return { ok: true, status: res.status, data: (payload ?? null) as T | null, message: null };
}

export async function getSession(): Promise<AuthUser | null> {
  const res = await authFetch<{ user?: AuthUser } | null>("/get-session");
  return res.ok ? res.data?.user ?? null : null;
}

export async function signIn(email: string, password: string): Promise<string | null> {
  const res = await authFetch<{ user?: AuthUser }>("/sign-in/email", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) return res.message ?? "登录失败";
  return res.data?.user ? null : "登录失败";
}

export async function signOut(): Promise<void> {
  await authFetch("/sign-out", { method: "POST" });
}

/** 平台管理员创建账号（自助注册已关闭）。返回 null 表示成功。 */
export async function adminCreateUser(input: {
  name: string;
  email: string;
  password: string;
}): Promise<string | null> {
  const res = await authFetch<{ user?: AuthUser }>("/admin/create-user", {
    method: "POST",
    body: JSON.stringify({ name: input.name, email: input.email, password: input.password }),
  });
  if (!res.ok) return res.message ?? "创建用户失败";
  return res.data?.user ? null : "创建用户失败";
}

export interface AdminUserRow extends AuthUser {
  createdAt?: string;
  banned?: boolean;
  banReason?: string | null;
  banExpires?: string | null;
}

export async function adminListUsers(
  searchTerm?: string,
): Promise<{ users: AdminUserRow[]; total: number; message: string | null }> {
  const params = new URLSearchParams({ limit: "100", offset: "0" });
  if (searchTerm) {
    params.set("searchValue", searchTerm);
    params.set("searchField", searchTerm.includes("@") ? "email" : "name");
  }
  const res = await authFetch<{ users?: AdminUserRow[]; total?: number }>(
    `/admin/list-users?${params.toString()}`,
  );
  if (!res.ok) return { users: [], total: 0, message: res.message };
  const users = res.data?.users ?? [];
  return { users, total: res.data?.total ?? users.length, message: null };
}

export async function adminBanUser(userId: string, reason?: string): Promise<string | null> {
  const res = await authFetch("/admin/ban-user", {
    method: "POST",
    body: JSON.stringify({ userId, banReason: reason?.trim() || undefined }),
  });
  return res.ok ? null : (res.message ?? "禁用失败");
}

export async function adminUnbanUser(userId: string): Promise<string | null> {
  const res = await authFetch("/admin/unban-user", {
    method: "POST",
    body: JSON.stringify({ userId }),
  });
  return res.ok ? null : (res.message ?? "启用失败");
}

export async function adminResetPassword(
  userId: string,
  newPassword: string,
): Promise<string | null> {
  const set = await authFetch("/admin/set-user-password", {
    method: "POST",
    body: JSON.stringify({ userId, newPassword }),
  });
  if (!set.ok) return set.message ?? "重置密码失败";

  const revoke = await authFetch("/admin/revoke-user-sessions", {
    method: "POST",
    body: JSON.stringify({ userId }),
  });
  return revoke.ok ? null : (revoke.message ?? "密码已改，但撤销旧会话失败");
}

export interface UserDeletionPreview {
  user: { id: string; email: string; name: string; role: string | null };
  personalOrganizations: Array<{ id: string; name: string; slug: string }>;
  counts: { items: number; logs: number; reviews: number; actions: number; total: number };
  requiresForce: boolean;
  canDelete: boolean;
  reason: string | null;
}

export async function adminPreviewDelete(
  userId: string,
): Promise<{ data: UserDeletionPreview | null; message: string | null }> {
  const res = await adminApiFetch<UserDeletionPreview>(
    `/admin/users/${encodeURIComponent(userId)}/deletion-preview`,
  );
  return res.ok ? { data: res.data, message: null } : { data: null, message: res.message };
}

export async function adminDeleteUser(userId: string, force: boolean): Promise<string | null> {
  const res = await adminApiFetch<{ email: string }>(
    `/admin/users/${encodeURIComponent(userId)}?force=${force ? "true" : "false"}`,
    { method: "DELETE" },
  );
  return res.ok ? null : (res.message ?? "删除失败");
}

export interface AdminAuditEvent {
  id: number;
  actorId: string;
  actorEmail: string;
  action: string;
  targetUserId: string | null;
  targetEmail: string | null;
  detail: Record<string, unknown>;
  ip: string | null;
  userAgent: string | null;
  createdAt: number;
}

export async function adminListAudit(
  limit = 30,
): Promise<{ events: AdminAuditEvent[]; message: string | null }> {
  const res = await adminApiFetch<{ events?: AdminAuditEvent[] }>(
    `/admin/audit?limit=${limit}`,
  );
  return res.ok
    ? { events: res.data?.events ?? [], message: null }
    : { events: [], message: res.message };
}
