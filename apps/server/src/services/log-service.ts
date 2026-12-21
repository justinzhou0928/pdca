import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import type { Log } from "@pdca/shared";
import type { PgDb } from "../db/pg/client.js";
import { items, logs, type ItemRow } from "../db/pg/schema.js";
import { actorOf, loadActors } from "../lib/actors.js";
import { toLog } from "../lib/dto.js";
import { badRequest, conflict, invalidTransition, notFound } from "../lib/errors.js";
import type { CreateLogBody, UpdateLogBody } from "../lib/validation.js";

async function requireItemForUpdate(db: PgDb, itemId: number): Promise<ItemRow> {
  const rows = await db
    .select()
    .from(items)
    .where(eq(items.id, itemId))
    .limit(1)
    .for("update");
  const row = rows[0];
  if (!row) throw notFound("事项不存在");
  return row;
}

async function requireItem(db: PgDb, itemId: number): Promise<ItemRow> {
  const rows = await db.select().from(items).where(eq(items.id, itemId)).limit(1);
  const row = rows[0];
  if (!row) throw notFound("事项不存在");
  return row;
}

function assertEditable(row: ItemRow, action: string): void {
  if (row.archivedAt !== null) throw conflict("ARCHIVED_ITEM", "已归档事项不能再修改");
  if (row.status !== "doing") throw invalidTransition(`只有执行中的事项可以${action}执行记录`);
}

export async function addLog(
  db: PgDb,
  projectId: string,
  itemId: number,
  input: CreateLogBody,
): Promise<Log> {
  const current = await requireItemForUpdate(db, itemId);
  assertEditable(current, "添加");

  if (input.createdAt !== undefined && input.createdAt > Date.now()) {
    throw badRequest("VALIDATION_ERROR", "执行时间不能晚于当前时间");
  }

  const rows = await db
    .insert(logs)
    .values({
      projectId,
      itemId,
      content: input.content,
      minutes: input.minutes ?? null,
      createdAt: input.createdAt !== undefined ? new Date(input.createdAt) : new Date(),
    })
    .returning();

  const row = rows[0];
  if (!row) throw notFound("执行记录创建失败");
  const actors = await loadActors(db, [row.createdBy, row.updatedBy]);
  return toLog(row, actorOf(actors, row.createdBy), actorOf(actors, row.updatedBy));
}

export async function updateLog(
  db: PgDb,
  itemId: number,
  logId: number,
  input: UpdateLogBody,
): Promise<Log> {
  const current = await requireItemForUpdate(db, itemId);
  assertEditable(current, "修改");

  if (input.createdAt !== undefined && input.createdAt > Date.now()) {
    throw badRequest("VALIDATION_ERROR", "执行时间不能晚于当前时间");
  }

  const existing = await db
    .select()
    .from(logs)
    .where(and(eq(logs.id, logId), eq(logs.itemId, itemId)))
    .limit(1);
  if (!existing[0]) throw notFound("执行记录不存在");
  if (existing[0].kind === "node") throw invalidTransition("节点变化的自动记录不可编辑");

  const patch: {
    content?: string;
    minutes?: number | null;
    createdAt?: Date;
    updatedBy?: SQL;
  } = {};
  if (input.content !== undefined) patch.content = input.content;
  if (input.minutes !== undefined) patch.minutes = input.minutes;
  if (input.createdAt !== undefined) patch.createdAt = new Date(input.createdAt);
  patch.updatedBy = sql`nullif(current_setting('app.user_id', true), '')`;

  const rows = await db
    .update(logs)
    .set(patch)
    .where(and(eq(logs.id, logId), eq(logs.itemId, itemId)))
    .returning();
  const row = rows[0];
  if (!row) throw notFound("执行记录不存在");
  const actors = await loadActors(db, [row.createdBy, row.updatedBy]);
  return toLog(row, actorOf(actors, row.createdBy), actorOf(actors, row.updatedBy));
}

export async function deleteLog(db: PgDb, itemId: number, logId: number): Promise<{ id: number }> {
  const current = await requireItemForUpdate(db, itemId);
  assertEditable(current, "删除");

  const existing = await db
    .select({ kind: logs.kind })
    .from(logs)
    .where(and(eq(logs.id, logId), eq(logs.itemId, itemId)))
    .limit(1);
  if (!existing[0]) throw notFound("执行记录不存在");
  if (existing[0].kind === "node") throw invalidTransition("节点变化的自动记录不可删除");

  const rows = await db
    .delete(logs)
    .where(and(eq(logs.id, logId), eq(logs.itemId, itemId)))
    .returning({ id: logs.id });
  if (!rows[0]) throw notFound("执行记录不存在");
  return rows[0];
}

export async function listLogs(db: PgDb, itemId: number): Promise<Log[]> {
  await requireItem(db, itemId);
  const rows = await db
    .select()
    .from(logs)
    .where(eq(logs.itemId, itemId))
    .orderBy(desc(logs.createdAt), desc(logs.id));
  const actors = await loadActors(
    db,
    rows.flatMap((row) => [row.createdBy, row.updatedBy]),
  );
  return rows.map((row) =>
    toLog(row, actorOf(actors, row.createdBy), actorOf(actors, row.updatedBy)),
  );
}
