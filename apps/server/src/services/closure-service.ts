import { desc, eq, isNull, sql } from "drizzle-orm";
import type { ClosureReason, ClosureSummary } from "@pdca/shared";
import type { PgDb } from "../db/pg/client.js";
import { actions, items, reviews } from "../db/pg/schema.js";
import { countOf } from "../lib/dto.js";
import { getExecutionBoard } from "./stage-service.js";
import { getWeekStats, weekRange } from "./week-stats-service.js";

const MAX_ROWS = 5;

/**
 * 本周闭环情况。
 * 关注四个环节：Plan（本周新增计划）、Do（执行记录）、Check（检查与达成）、Act（未转化改进项）。
 * 判定：执行中且已过截止时间（该检查）、或执行中但一条执行记录都没有。
 */
export async function getClosureSummary(
  db: PgDb,
  now: number = Date.now(),
): Promise<ClosureSummary> {
  const range = weekRange(now);
  const { from, to } = range;
  const stats = await getWeekStats(db, range);

  // 执行中事项的过程信息一次取全，用相关子查询限定在 doing 集合内，
  // 不再把该租户的全部执行记录拉出来做 group by。
  const board = await getExecutionBoard(db, now);

  const needsClose = board
    .flatMap((entry) => {
      const reasons: ClosureReason[] = [];
      if (entry.overdue) reasons.push("overdue");
      if (entry.logCount === 0) reasons.push("noLog");
      return reasons.length > 0 ? [{ item: entry.item, reasons }] : [];
    });

  const openActionRows = await db
    .select({
      id: actions.id,
      content: actions.content,
      createdAt: actions.createdAt,
      itemId: reviews.itemId,
      itemTitle: items.title,
      total: sql<string>`count(*) over ()`,
    })
    .from(actions)
    .innerJoin(reviews, eq(actions.reviewId, reviews.id))
    .innerJoin(items, eq(reviews.itemId, items.id))
    .where(isNull(actions.convertedToItemId))
    .orderBy(desc(actions.createdAt))
    .limit(MAX_ROWS);

  const openActionCount = countOf({ n: openActionRows[0]?.total });

  return {
    period: { from, to },
    week: {
      planned: stats.planned,
      logs: stats.logs,
      reviews: stats.reviews,
      achieved: stats.achieved,
      actions: stats.actions,
    },
    needsClose: needsClose.slice(0, MAX_ROWS),
    needsCloseCount: needsClose.length,
    openActions: openActionRows.map((row) => ({
      id: row.id,
      content: row.content,
      itemId: row.itemId,
      itemTitle: row.itemTitle,
      createdAt: row.createdAt.getTime(),
    })),
    openActionCount,
  };
}
