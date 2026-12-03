import { randomUUID } from "node:crypto";
import { afterAll } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { createApp } from "../app.js";
import {
  createPgPool,
  withProject,
  type PgDb,
  type PgPool,
  type ProjectContext,
} from "../db/pg/client.js";
import * as schema from "../db/pg/schema.js";
import * as authSchema from "../db/pg/auth-schema.js";
import { user } from "../db/pg/auth-schema.js";
import { loadLocalEnv } from "../lib/env.js";
import type { SessionUser } from "../lib/session.js";
import type { ListItemsQuery } from "../lib/validation.js";
import { listActionsPage } from "../services/action-service.js";
import { listItemsPage } from "../services/item-service.js";
import type { ActionFilter, ActionWithSource, Item } from "@pdca/shared";

loadLocalEnv();

const testUrl = process.env.APP_DATABASE_URL_TEST;
if (!testUrl) {
  throw new Error("APP_DATABASE_URL_TEST missing: unit tests must run against pdca_test only");
}
const TEST_URL: string = testUrl;

const authTestUrl = process.env.AUTH_DATABASE_URL_TEST;
if (!authTestUrl) {
  throw new Error("AUTH_DATABASE_URL_TEST missing: fixtures need pdca_auth");
}
const AUTH_TEST_URL: string = authTestUrl;

let sharedPool: PgPool | null = null;
export function getTestPool(): PgPool {
  if (!sharedPool) sharedPool = createPgPool(TEST_URL);
  return sharedPool;
}

let sharedAuthPool: PgPool | null = null;
/** 身份与项目成员池：auth.user / app.projects 的写入走 pdca_auth。 */
export function getTestAuthPool(): PgPool {
  if (!sharedAuthPool) sharedAuthPool = createPgPool(AUTH_TEST_URL);
  return sharedAuthPool;
}

export async function closeTestPool(): Promise<void> {
  if (sharedPool) {
    await sharedPool.end();
    sharedPool = null;
  }
  if (sharedAuthPool) {
    await sharedAuthPool.end();
    sharedAuthPool = null;
  }
}

export interface TestContext {
  pool: PgPool;
  user: SessionUser;
  projectId: string;
  ctx: ProjectContext;
  app: ReturnType<typeof createApp>;
  inProject: <T>(fn: (db: PgDb, ctx: ProjectContext) => Promise<T>) => Promise<T>;
}

export interface CreateContextOptions {
  session?: SessionUser | null;
  withProject?: boolean;
  role?: string | null;
}

/** 每个测试用例独立用户 + 独立项目，数据留在 pdca_test，靠 project 边界隔离。 */
export async function createTestContext(
  options: CreateContextOptions = {},
): Promise<TestContext> {
  const pool = getTestPool();
  const membershipPool = getTestAuthPool();
  const userId = randomUUID();
  const projectId = randomUUID();
  const email = `${userId.slice(0, 8)}@pdca.test`;

  const authDb = drizzle(membershipPool, { schema: { ...schema, ...authSchema } });
  const now = new Date();
  await authDb.insert(user).values({
    id: userId,
    email,
    name: "测试用户",
    emailVerified: true,
    createdAt: now,
    updatedAt: now,
  });

  if (options.withProject !== false) {
    await authDb.insert(schema.projects).values({
      id: projectId,
      name: "测试项目",
      ownerId: userId,
      visibility: "private",
      createdAt: now,
      updatedAt: now,
    });
    await authDb.insert(schema.projectMembers).values({
      projectId,
      userId,
      email,
      role: "owner",
      createdAt: now,
    });
  }

  const fake = options.session === undefined
    ? { id: userId, email, name: "测试用户", role: options.role ?? null }
    : options.session;

  const app = createApp({
    pool,
    membershipPool,
    getSessionUser: async () => fake,
  });

  const ctx: ProjectContext = { projectId, userId, role: "owner" };

  return {
    pool,
    user: fake ?? { id: "", email: "", name: "", role: null },
    projectId,
    ctx,
    app,
    inProject: (fn) => withProject(pool, ctx, fn),
  };
}

export async function listAllItems(
  db: PgDb,
  query: ListItemsQuery = {},
): Promise<Item[]> {
  return (await listItemsPage(db, query)).items;
}

export async function listAllActions(
  db: PgDb,
  filter: ActionFilter = "open",
): Promise<ActionWithSource[]> {
  return (await listActionsPage(db, filter)).items;
}

export function managePoolLifecycle(): void {
  afterAll(async () => {
    await closeTestPool();
  });
}

export async function requestJson<T>(
  app: ReturnType<typeof createApp>,
  path: string,
  init: { method?: string; body?: unknown; projectId?: string } = {},
): Promise<{ status: number; body: T }> {
  const headers: Record<string, string> = {};
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  if (init.projectId) headers["X-Project-Id"] = init.projectId;

  const res = await app.request(path, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });

  const body = (res.status === 204 ? null : await res.json()) as T;
  return { status: res.status, body };
}
