import { randomUUID } from "node:crypto";
import type { Hono } from "hono";
import type { PgPool } from "../infra/db.js";
import type { AppEnv, SessionUser } from "../infra/http.js";

export async function seedTestUser(
  pool: PgPool,
  email: string,
  role: string | null = null,
): Promise<SessionUser> {
  const id = randomUUID();
  const name = email.split("@")[0] ?? "user";
  await pool.exclusive(() =>
    pool.query(
      `insert into auth."user" (id, name, email, email_verified, role, created_at, updated_at)
       values ($1, $2, $3, false, $4, now(), now())`,
      [id, name, email, role],
    ),
  );
  return { id, email, name, role };
}

export async function testApp(pool: PgPool, user: SessionUser): Promise<Hono<AppEnv>> {
  const { createApp } = await import("../app.js");
  return createApp({ pool, getSessionUser: async () => user });
}

export function jsonRequest(
  path: string,
  method: string,
  body?: unknown,
  extra: Record<string, string> = {},
): Request {
  return new Request(`http://127.0.0.1:3000${path}`, {
    method,
    headers: { "content-type": "application/json", ...extra },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
