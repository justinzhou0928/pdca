import fs from "node:fs";
import path from "node:path";
import pg, { type PoolClient } from "pg";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { drizzle as drizzleNode } from "drizzle-orm/node-postgres";
import type { PgDatabase } from "drizzle-orm/pg-core";
import type { ProjectRole } from "@pdca/shared";
import * as schema from "../db/schema.js";
import { repoRoot } from "./env.js";

const { Pool } = pg;

export type PgDb = PgDatabase<any, typeof schema>;
type NativeClient = PoolClient;

export interface QueryResult<T> {
  rows: T[];
  rowCount: number | null;
}

export interface DbClient {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<QueryResult<T>>;
  release(): void;
}

/**
 * The app uses one logical database connection. Embedded PGlite and external PostgreSQL expose
 * the same raw-query, transaction and Drizzle-ORM surface so modules do not care which is active.
 */
export interface PgPool {
  readonly embedded: boolean;
  readonly orm: PgDb;
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<QueryResult<T>>;
  connect(): Promise<DbClient>;
  transaction<T>(
    context: ProjectContext,
    run: (db: PgDb, ctx: ProjectContext) => Promise<T>,
  ): Promise<T>;
  end(): Promise<void>;
}

export interface ProjectContext {
  projectId: string;
  userId: string;
  role: ProjectRole;
}

/** Embedded PGlite data directory. Override with PDCA_DATA_DIR. */
export function dataDirectory(): string {
  return process.env.PDCA_DATA_DIR?.trim() || path.join(repoRoot(), "data", "pglite");
}

/** Without DATABASE_URL the app uses its bundled PGlite database. */
export function isEmbeddedDatabase(): boolean {
  return !process.env.DATABASE_URL?.trim();
}

function pgliteQuery(pglite: PGlite) {
  return async function query<T = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ): Promise<QueryResult<T>> {
    if (params && params.length > 0) {
      const result = await pglite.query<T>(text, params);
      return { rows: result.rows, rowCount: result.affectedRows ?? null };
    }
    // exec() accepts multi-statement SQL (migrations) and returns every statement's result.
    const results = await pglite.exec(text);
    const last = results[results.length - 1] as
      | { rows?: T[]; affectedRows?: number }
      | undefined;
    return { rows: last?.rows ?? [], rowCount: last?.affectedRows ?? null };
  };
}

function createEmbeddedPool(): PgPool {
  const dir = dataDirectory();
  fs.mkdirSync(dir, { recursive: true });
  const pglite = new PGlite(dir);
  const orm = drizzlePglite(pglite, { schema }) as unknown as PgDb;
  const query = pgliteQuery(pglite);
  return {
    embedded: true,
    orm,
    query,
    // PGlite has one connection. The HTTP layer serializes requests in embedded mode, so a
    // request's begin/commit never interleaves with another request on this same connection.
    connect: async () => ({ query, release: () => {} }),
    transaction: (context, run) =>
      orm.transaction(async (tx) => run(tx as unknown as PgDb, context)),
    end: async () => {
      await pglite.close();
    },
  };
}

function createExternalPool(connectionString: string): PgPool {
  const native = new Pool({
    connectionString,
    application_name: "pdca",
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 8_000,
    statement_timeout: 15_000,
    idle_in_transaction_session_timeout: 30_000,
  });
  native.on("error", (error) => console.error("[pg] 连接池错误", error.message));
  const orm = drizzleNode(native, { schema }) as unknown as PgDb;

  const wrapClient = (client: NativeClient): DbClient => ({
    query: async <T = Record<string, unknown>>(text: string, params?: unknown[]) => {
      const result = await client.query(text, params as unknown[] | undefined);
      return { rows: result.rows as T[], rowCount: result.rowCount };
    },
    release: () => client.release(),
  });

  return {
    embedded: false,
    orm,
    query: async <T = Record<string, unknown>>(text: string, params?: unknown[]) => {
      const result = await native.query(text, params as unknown[] | undefined);
      return { rows: result.rows as T[], rowCount: result.rowCount };
    },
    connect: async () => wrapClient(await native.connect()),
    transaction: async (context, run) => {
      const client = await native.connect();
      try {
        await client.query("begin");
        const db = drizzleNode(client, { schema }) as unknown as PgDb;
        const result = await run(db, context);
        await client.query("commit");
        return result;
      } catch (error) {
        try {
          await client.query("rollback");
        } catch {
          // The original error is more useful than a rollback failure on a dead connection.
        }
        throw error;
      } finally {
        client.release();
      }
    },
    end: () => native.end(),
  };
}

export function createPgPool(connectionString?: string): PgPool {
  const url = connectionString?.trim();
  return url ? createExternalPool(url) : createEmbeddedPool();
}

let pool: PgPool | null = null;

/** Single database connection facade shared by identity, membership and business queries. */
export function getPool(): PgPool {
  if (!pool) pool = createPgPool(process.env.DATABASE_URL);
  return pool;
}

export async function closePool(): Promise<void> {
  if (!pool) return;
  const current = pool;
  pool = null;
  await current.end();
}

/**
 * Every business use case runs in one transaction. Project isolation is enforced by the
 * scoped service queries (all of them require projectId); there is no database RLS layer.
 */
export async function withTransaction<T>(
  pool: PgPool,
  context: ProjectContext,
  run: (db: PgDb, ctx: ProjectContext) => Promise<T>,
): Promise<T> {
  return pool.transaction(context, run);
}
