import { and, count, desc, eq, gte, isNull, lte } from "drizzle-orm";
import type { ClosureReason, ClosureSummary } from "@pdca/shared";
import dayjs from "dayjs";
import type { PgDb } from "../db/pg/client.js";
import { actions, items, logs, reviews } from "../db/pg/schema.js";
import { countOf, toItem } from "../lib/dto.js";

const MAX_ROWS = 5;

/** 以周一为一周起点，返回本周的时间区间（本地时区） */
function weekRange(now: number): { from: number; to: number } {
  const day = dayjs(now).startOf("day");
  const monday = day.subtract((day.day() + 6) % 7, "day");
  return { from: monday.valueOf(), to: monday.add(7, "day").valueOf() - 1 };
}

/**
 * 本周闭环情况。
 * 关注四个环节：Plan（本周新增计划）、Do（执行记录）、Check（复盘与达成）、Act（未转化改进项）。
 * 缺口判定：进行中且已过截止时间（该收口）、或进行中但一条执行记录都没有。
 */
export async function getClosureSummary(
  db: PgDb,
  now: number = Date.now(),
): Promise<ClosureSummary> {
  const { from, to } = weekRange(now);

  const planned = countOf(
    (
      await db
        .select({ n: count() })
        .from(items)
        .where(and(gte(items.createdAt, new Date(from)), lte(items.createdAt, new Date(to))))
    )[0],
  );

  const logCount = countOf(
    (
      await db
        .select({ n: count() })
        .from(logs)
        .where(and(gte(logs.createdAt, new Date(from)), lte(logs.createdAt, new Date(to))))
    )[0],
  );

  const weekReviews = await db
    .select()
    .from(reviews)
    .where(and(gte(reviews.createdAt, new Date(from)), lte(reviews.createdAt, new Date(to))));

  const achieved = weekReviews.filter((review) => review.achieved).length;

  const doingRows = await db
    .select()
    .from(items)
    .where(and(eq(items.status, "doing"), isNull(items.archivedAt)));

  const logRows = await db
    .select({ itemId: logs.itemId, n: count() })
    .from(logs)
    .groupBy(logs.itemId);
  const logByItem = new Map(logRows.map((row) => [row.itemId, Number(row.n)]));

  const needsClose = doingRows
    .flatMap((row) => {
      const reasons: ClosureReason[] = [];
      if (row.dueAt !== null && row.dueAt.getTime() < now) reasons.push("overdue");
      if ((logByItem.get(row.id) ?? 0) === 0) reasons.push("noLog");
      return reasons.length > 0 ? [{ item: toItem(row), reasons }] : [];
    })
    .sort((left, right) => {
      const leftDue = left.item.dueAt ?? Number.MAX_SAFE_INTEGER;
      const rightDue = right.item.dueAt ?? Number.MAX_SAFE_INTEGER;
      return leftDue - rightDue;
    });

  const openActionRows = await db
    .select({
      id: actions.id,
      content: actions.content,
      createdAt: actions.createdAt,
      itemId: reviews.itemId,
      itemTitle: items.title,
    })
    .from(actions)
    .innerJoin(reviews, eq(actions.reviewId, reviews.id))
    .innerJoin(items, eq(reviews.itemId, items.id))
    .where(isNull(actions.convertedToItemId))
    .orderBy(desc(actions.createdAt))
    .limit(MAX_ROWS);

  const openActionCount = countOf(
    (
      await db
        .select({ n: count() })
        .from(actions)
        .where(isNull(actions.convertedToItemId))
    )[0],
  );

  return {
    period: { from, to },
    week: {
      planned,
      logs: logCount,
      reviews: weekReviews.length,
      achieved,
    },
    needsClose: needsClose.slice(0, MAX_ROWS),
    needsCloseCount: needsClose.length,
    openActions: openActionRows.map((row) => ({
      ...row,
      createdAt: row.createdAt.getTime(),
    })),
    openActionCount,
  };
}
