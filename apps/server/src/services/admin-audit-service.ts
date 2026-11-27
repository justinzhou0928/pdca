import { desc } from "drizzle-orm";
import type { PgDb, PgPool } from "../db/pg/client.js";
import { withPlatformAdmin } from "../db/pg/client.js";
import {
  adminAuditEvents,
  type AdminAuditEventRow,
} from "../db/pg/schema.js";

export type AdminAuditAction =
  | "user.create"
  | "user.ban"
  | "user.unban"
  | "user.reset_password"
  | "user.revoke_sessions"
  | "user.delete";

export interface RecordAdminAuditInput {
  actorId: string;
  actorEmail: string;
  action: AdminAuditAction;
  targetUserId?: string | null;
  targetEmail?: string | null;
  detail?: Record<string, unknown>;
  ip?: string | null;
  userAgent?: string | null;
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

function toEvent(row: AdminAuditEventRow): AdminAuditEvent {
  return {
    id: row.id,
    actorId: row.actorId,
    actorEmail: row.actorEmail,
    action: row.action,
    targetUserId: row.targetUserId,
    targetEmail: row.targetEmail,
    detail: row.detail,
    ip: row.ip,
    userAgent: row.userAgent,
    createdAt: row.createdAt.getTime(),
  };
}

/** 在调用方事务内写入审计，保证“操作 + 审计”同一提交。 */
export async function recordAdminAudit(
  db: PgDb,
  input: RecordAdminAuditInput,
): Promise<void> {
  await db.insert(adminAuditEvents).values({
    actorId: input.actorId,
    actorEmail: input.actorEmail,
    action: input.action,
    targetUserId: input.targetUserId ?? null,
    targetEmail: input.targetEmail ?? null,
    detail: input.detail ?? {},
    ip: input.ip ?? null,
    userAgent: input.userAgent ?? null,
    createdAt: new Date(),
  });
}

export async function listAdminAudit(db: PgDb, limit = 50): Promise<AdminAuditEvent[]> {
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 100);
  const rows = await db
    .select()
    .from(adminAuditEvents)
    .orderBy(desc(adminAuditEvents.createdAt), desc(adminAuditEvents.id))
    .limit(safeLimit);
  return rows.map(toEvent);
}

export async function recordAdminAuditAsPlatformAdmin(
  pool: PgPool,
  input: RecordAdminAuditInput,
): Promise<void> {
  await withPlatformAdmin(pool, input.actorId, (db) => recordAdminAudit(db, input));
}

export async function listAdminAuditAsPlatformAdmin(
  pool: PgPool,
  actorId: string,
  limit = 50,
): Promise<AdminAuditEvent[]> {
  return withPlatformAdmin(pool, actorId, (db) => listAdminAudit(db, limit));
}