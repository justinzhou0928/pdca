import pg from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema.js";


const { Pool } = pg;

export type PgDb = NodePgDatabase<typeof schema>;
export type PgPool = InstanceType<typeof Pool>;

export interface TenantContext {
  tenantId: string;
  userId: string;
  isPlatformAdmin: boolean;
}

export function createPgPool(connectionString: string): PgPool {
  const pool = new Pool({
    connectionString,
    application_name: "pdca",
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 8_000,
    statement_timeout: 15_000,
    idle_in_transaction_session_timeout: 30_000,
  });

  // 空闲连接报错若无人监听会直接打崩进程。
  pool.on("error", (error) => {
    console.error("[pg] 连接池错误", error.message);
  });

  return pool;
}

/** 进程级共享的应用连接池（pdca_app，非超级用户，RLS 生效）。 */
let appPool: PgPool | null = null;

export function getAppPool(): PgPool {
  if (!appPool) {
    appPool = createPgPool(
      process.env.APP_DATABASE_URL ?? "postgresql://localhost:5432/pdca",
    );
  }
  return appPool;
}

/**
 * 身份与租户边界专用池（pdca_auth，BYPASSRLS）。
 * 只有 Better Auth 与个人租户初始化使用；业务读写一律走 getAppPool，
 * 二者不互相顶替，避免把业务查询带进高权限通道。
 */
let authPool: PgPool | null = null;

export function getAuthPool(): PgPool {
  if (!authPool) {
    const url = process.env.AUTH_DATABASE_URL;
    if (!url) {
      throw new Error(
        "[pdca] 缺少 AUTH_DATABASE_URL（pdca_auth 连接串，用于 auth 与 tenancy 表）",
      );
    }
    authPool = createPgPool(url);
  }
  return authPool;
}

/**
 * 每个请求在自己的事务里设置租户上下文。
 * RLS 策略读取 app.tenant_id / app.is_platform_admin，未设置时默认看不到任何行。
 */
export async function withTenant<T>(
  pool: PgPool,
  context: TenantContext,
  run: (db: PgDb, ctx: TenantContext) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();

  try {
    await client.query("begin");
    await client.query(
      `select
         set_config('app.tenant_id', $1, true),
         set_config('app.user_id', $2, true),
         set_config('app.is_platform_admin', $3, true)`,
      [context.tenantId, context.userId, context.isPlatformAdmin ? "on" : "off"],
    );

    const db = drizzle(client, { schema });
    const result = await run(db, context);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

/** 平台管理员的全租户读取；写操作仍应带上具体 tenant_id */
export function withPlatformAdmin<T>(
  pool: PgPool,
  userId: string,
  run: (db: PgDb) => Promise<T>,
): Promise<T> {
  return withTenant(pool, { tenantId: "", userId, isPlatformAdmin: true }, run);
}
