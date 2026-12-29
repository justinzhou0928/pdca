import { createHmac, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import type { PgPool } from "../../infra/db.js";
import type { AppEnv } from "../../infra/http.js";
import { getAuth, grantInitialAdmin } from "./auth.js";

const LOCAL_ACCOUNT_CONTEXT = "pdca-local-account-v1";
const LOCAL_ACCOUNT_EMAIL = "local@pdca.local";

export interface DesktopBootstrap {
  token: string;
  email: string;
  password: string;
  baseUrl: string;
}

export function isDesktopRuntime(env: Record<string, string | undefined> = process.env): boolean {
  return env.PDCA_DESKTOP === "1";
}

/**
 * The desktop window cannot copy Electron's session cookies, so it visits a short-lived
 * loopback-only endpoint instead. Everything is opt-in through environment variables set by
 * the desktop shell; normal server deployments never expose this route.
 */
export function desktopBootstrap(
  env: Record<string, string | undefined> = process.env,
): DesktopBootstrap | null {
  if (!isDesktopRuntime(env)) return null;
  const token = env.PDCA_DESKTOP_BOOTSTRAP_TOKEN?.trim();
  const secret = env.BETTER_AUTH_SECRET?.trim();
  if (!token || !secret) return null;
  const email = env.PDCA_DESKTOP_EMAIL?.trim() || LOCAL_ACCOUNT_EMAIL;
  return {
    token,
    email,
    password: deriveLocalPassword(secret),
    baseUrl: env.BETTER_AUTH_URL?.trim() || "http://127.0.0.1:3000",
  };
}

export function deriveLocalPassword(authSecret: string): string {
  return createHmac("sha256", authSecret)
    .update(LOCAL_ACCOUNT_CONTEXT)
    .digest("base64url")
    .slice(0, 32);
}

export function tokenMatches(expected: string, actual: string): boolean {
  const expectedBytes = Buffer.from(expected);
  const actualBytes = Buffer.from(actual);
  return expectedBytes.length === actualBytes.length && timingSafeEqual(expectedBytes, actualBytes);
}

async function authRequest(
  pool: PgPool,
  path: string,
  body: Record<string, string>,
  bootstrap: DesktopBootstrap,
): Promise<Response> {
  return getAuth(pool).handler(
    new Request(`${bootstrap.baseUrl}/api/auth/${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: bootstrap.baseUrl,
        "x-forwarded-for": "127.0.0.1",
      },
      body: JSON.stringify(body),
    }),
  );
}

async function localSession(pool: PgPool, bootstrap: DesktopBootstrap): Promise<Response> {
  const credentials = { email: bootstrap.email, password: bootstrap.password };
  let authResponse = await authRequest(pool, "sign-in/email", credentials, bootstrap);
  if (authResponse.status === 401) {
    authResponse = await authRequest(
      pool,
      "sign-up/email",
      { name: "本地用户", ...credentials },
      bootstrap,
    );
  }
  if (!authResponse.ok) {
    console.error(`[desktop] local session failed: HTTP ${authResponse.status}`);
    return Response.json(
      { error: { code: "DESKTOP_SESSION_FAILED", message: "本地账号登录失败" } },
      { status: 502 },
    );
  }
  const payload = (await authResponse
    .clone()
    .json()
    .catch(() => null)) as { user?: { id?: string } } | null;
  if (payload?.user?.id) {
    await grantInitialAdmin(pool, payload.user.id);
  }

  const headers = new Headers({
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
    "content-type": "application/json",
  });
  for (const cookie of authResponse.headers.getSetCookie()) {
    headers.append("set-cookie", cookie);
  }
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
}

export function desktopSessionRoutes(bootstrap: DesktopBootstrap, pool: PgPool): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  routes.post("/session", (c) => {
    const token = c.req.header("x-desktop-bootstrap-token") ?? "";
    if (!tokenMatches(bootstrap.token, token)) {
      return c.json({ error: { code: "NOT_FOUND", message: "接口不存在" } }, 404);
    }
    return localSession(pool, bootstrap);
  });
  return routes;
}
