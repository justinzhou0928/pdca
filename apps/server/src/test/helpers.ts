import { randomUUID } from "node:crypto";
import { afterAll } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { createApp } from "../app.js";
import {
  createPgPool,
  withTenant,
  type PgDb,
  type PgPool,
  type TenantContext,
} from "../db/pg/client.js";
import { member, organization, user } from "../db/pg/auth-schema.js";
import * as schema from "../db/pg/schema.js";
import * as authSchema from "../db/pg/auth-schema.js";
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
/** 身份夹具专用池：auth.user 的写入在应用角色权限之外，走 pdca_auth。 */
export function getTestAuthPool(): PgPool {
  if (!sharedAuthPool) sharedAuthPool = createPgPool(AUTH_TEST_URL);
  return sharedAuthPool;
}

/** 关闭共享池，避免 vitest 进程挂住；每个测试文件顶层调用 managePoolLifecycle()。 */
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
  /** 当前登录用户（fake 会话） */
  user: SessionUser;
  tenantId: string;
  ctx: TenantContext;
  app: ReturnType<typeof createApp>;
  /** 以本测试租户的事务直接跑 service */
  inTenant: <T>(fn: (db: PgDb, ctx: TenantContext) => Promise<T>) => Promise<T>;
}

export interface CreateContextOptions {
  /** 传 null 模拟未登录；默认返回 fake 会话 */
  session?: SessionUser | null;
  /** false 时不建个人租户（模拟无租户账号） */
  withTenant?: boolean;
  /** 覆盖 fake 会话里的平台角色，用于管理员接口测试 */
  role?: string | null;
}

/**
 * 每个测试用独立用户 + 独立个人租户（随机 UUID），互不干扰；
 * 数据留在 pdca_test，靠租户隔离，不跨用例串数据。
 */
export async function createTestContext(
  options: CreateContextOptions = {},
): Promise<TestContext> {
  const pool = getTestPool();
  const userId = randomUUID();
  const tenantId = randomUUID();
  const email = `${userId.slice(0, 8)}@pdca.test`;

  const authDb = drizzle(getTestAuthPool(), { schema: { ...schema, ...authSchema } });
  const now = new Date();
  await authDb.insert(user).values({
    id: userId,
    email,
    name: "测试用户",
    emailVerified: true,
    createdAt: now,
    updatedAt: now,
  });

  await withTenant(pool, { tenantId: "", userId, isPlatformAdmin: true }, async (db) => {
    if (options.withTenant !== false) {
      await db.insert(organization).values({
        id: tenantId,
        name: "个人空间",
        slug: `personal-${tenantId}`,
        createdAt: now,
        metadata: '{"type":"personal"}',
      });
      await db.insert(member).values({
        id: randomUUID(),
        organizationId: tenantId,
        userId,
        role: "owner",
        createdAt: now,
      });
    }
  });

  const fake = options.session === undefined
    ? { id: userId, email, name: "测试用户", role: options.role ?? null }
    : options.session;

  const app = createApp({
    pool,
    getSessionUser: async () => fake,
  });

  const ctx: TenantContext = { tenantId, userId, isPlatformAdmin: false };

  return {
    pool,
    user: fake ?? { id: "", email: "", name: "", role: null },
    tenantId,
    ctx,
    app,
    inTenant: (fn) => withTenant(pool, ctx, fn),
  };
}

/** 平台管理员全租户视图（RLS 测试用）。 */
export function asPlatformAdmin<T>(
  t: TestContext,
  fn: (db: PgDb, ctx: TenantContext) => Promise<T>,
): Promise<T> {
  return withTenant(t.pool, { tenantId: t.tenantId, userId: t.ctx.userId, isPlatformAdmin: true }, fn);
}

/** 测试里需要「全部结果」时用这两个包装，避免为了测试保留生产端不分页接口。 */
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

/** 注册 afterAll 释放连接池；每个测试文件顶层调用一次。 */
export function managePoolLifecycle(): void {
  afterAll(async () => {
    await closeTestPool();
  });
}

export async function requestJson<T>(
  app: ReturnType<typeof createApp>,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<{ status: number; body: T }> {
  const headers: Record<string, string> = {};
  if (init.body !== undefined) headers["Content-Type"] = "application/json";

  const res = await app.request(path, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });

  const body = (await res.json()) as T;
  return { status: res.status, body };
}
