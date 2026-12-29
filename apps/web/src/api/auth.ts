/** Client helpers for Better Auth's local credential and optional GitHub OAuth endpoints. */

import type { SupportedLocale } from "@pdca/shared";
import i18n from "../i18n";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string | null;
  locale?: string | null;
}

export interface AuthMethods {
  password: boolean;
  github: boolean;
  registration: boolean;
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

/** 认证请求的传输或服务错误；401 在会话检查中单独视为匿名。 */
export class AuthRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthRequestError";
  }
}

async function authFetch<T>(path: string, init: RequestInit = {}): Promise<AuthResponse<T>> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) headers.set("Content-Type", "application/json");
  headers.set("Accept", "application/json");
  headers.set("Accept-Language", i18n.resolvedLanguage ?? "en");

  let res: Response;
  try {
    res = await fetch(`/api/auth${path}`, { ...init, headers });
  } catch (cause) {
    if (init.signal?.aborted) throw cause;
    return {
      ok: false,
      status: 0,
      data: null,
      message: i18n.t("auth.network"),
      code: "NETWORK_ERROR",
    };
  }
  const payload: unknown = await res.json().catch(() => null);
  const record = payload as Record<string, unknown> | null;
  const flat = record as { message?: string; code?: string } | null;
  const nested = record?.error as { message?: string; code?: string } | undefined;

  if (!res.ok) {
    let message = i18n.t("auth.failed");
    const code = flat?.code ?? nested?.code ?? null;
    if (code === "INVALID_ORIGIN") message = i18n.t("auth.invalidOrigin");
    return {
      ok: false,
      status: res.status,
      data: null,
      message,
      code,
    };
  }
  if (record && "error" in record && record.error) {
    return {
      ok: false,
      status: res.status,
      data: null,
      message: i18n.t("auth.failed"),
      code: flat?.code ?? nested?.code ?? null,
    };
  }
  return {
    ok: true,
    status: res.status,
    data: (payload ?? null) as T | null,
    message: null,
    code: null,
  };
}

function localizedError(result: AuthResponse<unknown>): string {
  switch (result.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return i18n.t("auth.invalidCredentials");
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return i18n.t("auth.emailExists");
    case "PASSWORD_TOO_SHORT":
      return i18n.t("auth.passwordTooShort");
    case "PASSWORD_TOO_LONG":
      return i18n.t("auth.passwordTooLong");
    case "INVALID_EMAIL":
      return i18n.t("auth.invalidEmail");
    case "INVALID_PASSWORD":
      return i18n.t("auth.invalidPassword");
    case "INVALID_ORIGIN":
      return i18n.t("auth.invalidOrigin");
    default:
      return result.message ?? i18n.t("errors.unknown");
  }
}

export async function getAuthMethods(): Promise<AuthMethods> {
  try {
    const response = await fetch("/api/auth-methods", { headers: { Accept: "application/json" } });
    if (!response.ok) return { password: true, github: false, registration: true };
    const data = (await response.json()) as Partial<AuthMethods>;
    return {
      password: data.password !== false,
      github: Boolean(data.github),
      registration: data.registration !== false,
    };
  } catch {
    return { password: true, github: false, registration: true };
  }
}

export async function getSession(signal?: AbortSignal): Promise<AuthUser | null> {
  const res = await authFetch<{ user?: AuthUser } | null>("/get-session", {
    signal,
    cache: "no-store",
  });
  if (res.ok) return res.data?.user ?? null;
  // 只有明确的 401 才代表未登录；网络错误和 5xx 必须进入可重试错误态。
  if (res.status === 401) return null;
  throw new AuthRequestError(
    res.message ?? i18n.t("auth.statusCheckFailed", { status: res.status }),
  );
}

export async function signInEmail(email: string, password: string): Promise<AuthResult> {
  const res = await authFetch("/sign-in/email", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  return { error: res.ok ? null : localizedError(res) };
}

export async function signUpEmail(
  name: string,
  email: string,
  password: string,
): Promise<AuthResult> {
  const res = await authFetch("/sign-up/email", {
    method: "POST",
    body: JSON.stringify({ name, email, password }),
  });
  return { error: res.ok ? null : localizedError(res) };
}

/** GitHub 只回跳当前同源站内地址，保留 pathname 与 search（例如邀请链接）。 */
export function sameOriginCallbackUrl(
  location: Pick<Location, "origin" | "pathname" | "search"> = window.location,
): string {
  const pathname = location.pathname.startsWith("/") ? location.pathname : "/";
  const search = location.search.startsWith("?") ? location.search : "";
  try {
    const target = new URL(`${pathname}${search}`, location.origin);
    return target.origin === location.origin ? target.toString() : `${location.origin}/`;
  } catch {
    return `${location.origin}/`;
  }
}

export async function startGithubLogin(): Promise<string | null> {
  const res = await authFetch<{ url?: string }>("/sign-in/social", {
    method: "POST",
    body: JSON.stringify({
      provider: "github",
      callbackURL: sameOriginCallbackUrl(window.location),
    }),
  });
  if (!res.ok) return localizedError(res);
  if (!res.data?.url) return i18n.t("auth.githubNoUrl");
  window.location.assign(res.data.url);
  return null;
}

export async function signOut(): Promise<void> {
  const res = await authFetch("/sign-out", { method: "POST" });
  if (!res.ok) throw new AuthRequestError(localizedError(res));
}

/** Persist the interface language on the signed-in account (not project-scoped). */
export async function saveLocalePreference(locale: SupportedLocale): Promise<void> {
  const response = await fetch("/api/me/preferences", {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "Accept-Language": locale,
    },
    body: JSON.stringify({ locale }),
  });
  if (!response.ok) throw new AuthRequestError(i18n.t("errors.unknown"));
}
