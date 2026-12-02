/** 认证客户端：直连 /api/auth/*，不引入额外 SDK。 */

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

async function authFetch<T>(path: string, init: RequestInit = {}): Promise<AuthResponse<T>> {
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
      message = "当前访问地址未被服务端信任，请改用正确地址访问，或联系管理员将地址加入信任列表";
    }
    return { ok: false, status: res.status, data: null, message };
  }

  if (record && "error" in record && record.error) {
    return { ok: false, status: res.status, data: null, message: err?.message ?? "认证失败" };
  }

  return { ok: true, status: res.status, data: (payload ?? null) as T | null, message: null };
}

export async function getSession(): Promise<AuthUser | null> {
  const res = await authFetch<{ user?: AuthUser } | null>("/get-session");
  return res.ok ? (res.data?.user ?? null) : null;
}

export interface AuthMode {
  casdoor: boolean;
  local: boolean;
}

export async function getAuthMode(): Promise<AuthMode> {
  const res = await fetch("/api/auth-mode", { headers: { Accept: "application/json" } });
  if (!res.ok) return { casdoor: false, local: true };
  const data = (await res.json().catch(() => null)) as Partial<AuthMode> | null;
  return { casdoor: Boolean(data?.casdoor), local: data?.local !== false };
}

/** 跳转 Casdoor 授权页；返回错误文案，成功时浏览器已离开当前页。 */
export async function startCasdoorLogin(): Promise<string | null> {
  const res = await authFetch<{ url?: string }>("/sign-in/social", {
    method: "POST",
    body: JSON.stringify({
      provider: "casdoor",
      callbackURL: `${window.location.origin}/today`,
    }),
  });
  if (!res.ok) return res.message ?? "无法启动 Casdoor 登录";
  if (!res.data?.url) return "Casdoor 未返回授权地址";
  window.location.assign(res.data.url);
  return null;
}

/** 本地应急登录；仅在 AUTH_LOCAL_LOGIN != 0 时可用。 */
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