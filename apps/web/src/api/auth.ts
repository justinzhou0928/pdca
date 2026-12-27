/** Client helpers for Better Auth's local credential and optional GitHub OAuth endpoints. */

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string | null;
}

export interface AuthMethods {
  password: boolean;
  github: boolean;
}

interface AuthResponse<T> {
  ok: boolean;
  status: number;
  data: T | null;
  message: string | null;
  code: string | null;
}

export interface AuthResult {
  error: string | null;
}

async function authFetch<T>(path: string, init: RequestInit = {}): Promise<AuthResponse<T>> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) headers.set("Content-Type", "application/json");
  headers.set("Accept", "application/json");

  const res = await fetch(`/api/auth${path}`, { ...init, headers });
  const payload: unknown = await res.json().catch(() => null);
  const record = payload as Record<string, unknown> | null;
  const flat = record as { message?: string; code?: string } | null;
  const nested = record?.error as { message?: string; code?: string } | undefined;

  if (!res.ok) {
    let message = nested?.message ?? flat?.message ?? `认证服务返回 ${res.status}`;
    if (flat?.code === "INVALID_ORIGIN") {
      message = "当前访问地址未被服务端信任，请改用正确地址访问，或联系管理员将地址加入信任列表";
    }
    return {
      ok: false,
      status: res.status,
      data: null,
      message,
      code: flat?.code ?? nested?.code ?? null,
    };
  }
  if (record && "error" in record && record.error) {
    return {
      ok: false,
      status: res.status,
      data: null,
      message: nested?.message ?? "认证失败",
      code: flat?.code ?? nested?.code ?? null,
    };
  }
  return { ok: true, status: res.status, data: (payload ?? null) as T | null, message: null, code: null };
}

function localizedError(result: AuthResponse<unknown>): string {
  switch (result.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return "邮箱或密码错误";
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "该邮箱已经注册，请直接登录";
    case "PASSWORD_TOO_SHORT":
      return "密码长度不符合要求";
    case "PASSWORD_TOO_LONG":
      return "密码过长";
    case "INVALID_EMAIL":
      return "邮箱格式不正确";
    case "INVALID_PASSWORD":
      return "密码不合法";
    default:
      return result.message ?? "操作失败，请重试";
  }
}

export async function getAuthMethods(): Promise<AuthMethods> {
  try {
    const response = await fetch("/api/auth-methods", { headers: { Accept: "application/json" } });
    if (!response.ok) return { password: true, github: false };
    const data = (await response.json()) as Partial<AuthMethods>;
    return { password: data.password !== false, github: Boolean(data.github) };
  } catch {
    return { password: true, github: false };
  }
}

export async function getSession(): Promise<AuthUser | null> {
  const res = await authFetch<{ user?: AuthUser } | null>("/get-session");
  return res.ok ? res.data?.user ?? null : null;
}

export async function signInEmail(email: string, password: string): Promise<AuthResult> {
  const res = await authFetch("/sign-in/email", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  return { error: res.ok ? null : localizedError(res) };
}

export async function signUpEmail(name: string, email: string, password: string): Promise<AuthResult> {
  const res = await authFetch("/sign-up/email", {
    method: "POST",
    body: JSON.stringify({ name, email, password }),
  });
  return { error: res.ok ? null : localizedError(res) };
}

export async function startGithubLogin(): Promise<string | null> {
  const res = await authFetch<{ url?: string }>("/sign-in/social", {
    method: "POST",
    body: JSON.stringify({
      provider: "github",
      callbackURL: `${window.location.origin}/today`,
    }),
  });
  if (!res.ok) return localizedError(res);
  if (!res.data?.url) return "GitHub 未返回授权地址";
  window.location.assign(res.data.url);
  return null;
}

export async function signOut(): Promise<void> {
  await authFetch("/sign-out", { method: "POST" });
}
