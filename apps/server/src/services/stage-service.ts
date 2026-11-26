import { and, asc, eq, isNull, sql } from "drizzle-orm";
import {
  DAY_MS,
  isPastDue,
  startOfLocalDay,
  type ExecutionEntry,
  type StageCounts,
} from "@pdca/shared";
import type { PgDb } from "../db/pg/client.js";
import { items } from "../db/pg/schema.js";
import { countOf, toItem } from "../lib/dto.js";

/**
 * 一次聚合出四阶段待办数。
 * 用 filter 聚合成单条 SQL，避免为每个阶段各扫一次表；RLS 仍在事务内生效。
 */
export async function getStageCounts(db: PgDb): Promise<StageCounts> {
  // 待检查口径与 getCheckQueue 一致：已逾期，或今天到期。
  const dayStartMs = startOfLocalDay(Date.now());
  const startOfDay = new Date(dayStartMs);
  const endOfDay = new Date(dayStartMs + DAY_MS - 1);
  // 一条 SQL 拿齐六个计数：两个聚合子查询 + 一个相关子查询。
  // 注意相关子查询必须写全表名，否则 "id" 会被解析成内部表的列。
  const result = await db.execute<{
    plan: string;
    doing: string;
    reviewable: string;
    open: string;
    converted: string;
  }>(sql`
    select
      (select count(*) from app.items
        where app.items.status = 'plan' and app.items.archived_at is null) as plan,
      (select count(*) from app.items
        where app.items.status = 'doing' and app.items.archived_at is null) as doing,
      (select count(*) from app.items
        where app.items.status = 'doing'
          and app.items.archived_at is null
          and (
            app.items.due_at < now()
            or (app.items.due_at >= ${startOfDay} and app.items.due_at <= ${endOfDay})
          )) as reviewable,
      (select count(*) from app.actions where app.actions.converted_to_item_id is null) as open,
      (select count(*) from app.actions where app.actions.converted_to_item_id is not null) as converted
  `);

  const row = result.rows[0];
  return {
    plan: countOf({ n: row?.plan }),
    doing: countOf({ n: row?.doing }),
    reviewable: countOf({ n: row?.reviewable }),
    actionsOpen: countOf({ n: row?.open }),
    actionsConverted: countOf({ n: row?.converted }),
  };
}

/**
 * 执行板：执行中事项 + 执行记录条数与最后记录时间。
 * 用相关子查询而不是 join + group by，避免把整张 logs 表拉进来聚合。
 */
export async function getExecutionBoard(
  db: PgDb,
  now: number = Date.now(),
): Promise<ExecutionEntry[]> {
  const rows = await db
    .select({
      item: items,
      logCount: sql<string>`(select count(*) from app.logs where app.logs.item_id = app.items.id)`,
      lastLogAt: sql<Date | null>`(select max(app.logs.created_at) from app.logs where app.logs.item_id = app.items.id)`,
    })
    .from(items)
    .where(and(eq(items.status, "doing"), isNull(items.archivedAt)))
    .orderBy(asc(items.dueAt));

  return rows.map((row) => {
    const item = toItem(row.item);
    return {
      item,
      logCount: countOf({ n: row.logCount }),
      lastLogAt: row.lastLogAt === null ? null : new Date(row.lastLogAt).getTime(),
      overdue: isPastDue(item.dueAt, now),
    };
  });
}

/**
 * 检查队列：到点该判达成的执行中事项。
 * 条件：已逾期，或今天到期。还在执行、截止未到的事项留在执行板；
 * 提前完成的事项直接在详情页提交检查，不提前进队列催检查。
 */
export async function getCheckQueue(
  db: PgDb,
  now: number = Date.now(),
): Promise<ExecutionEntry[]> {
  const board = await getExecutionBoard(db, now);
  const dayStartMs = startOfLocalDay(now);
  const dayEndMs = dayStartMs + DAY_MS - 1;
  const isDueToday = (dueAt: number | null): boolean =>
    dueAt !== null && dueAt >= dayStartMs && dueAt <= dayEndMs;

  return board
    .filter((entry) => entry.overdue || isDueToday(entry.item.dueAt))
    .sort((left, right) => {
      if (left.overdue !== right.overdue) return left.overdue ? -1 : 1;
      const leftDue = left.item.dueAt ?? Number.MAX_SAFE_INTEGER;
      const rightDue = right.item.dueAt ?? Number.MAX_SAFE_INTEGER;
      return leftDue - rightDue;
    });
}
