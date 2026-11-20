import { and, count, desc, eq, gte, isNull, lte } from "drizzle-orm";
import dayjs, { type Dayjs } from "dayjs";
import isoWeek from "dayjs/plugin/isoWeek.js";
import type { WeeklyDashboard } from "@pdca/shared";
import type { PgDb } from "../db/pg/client.js";
import { actions, items, logs, reviews } from "../db/pg/schema.js";
import { countOf, toItem, toReview } from "../lib/dto.js";
import { badRequest } from "../lib/errors.js";

dayjs.extend(isoWeek);

function resolveWeekStart(input: string | undefined, now: number): Dayjs {
  if (!input) return dayjs(now).startOf("isoWeek");

  const match = /^(\d{4})-W(\d{2})$/.exec(input);
  if (!match) throw badRequest("VALIDATION_ERROR", "week 格式应为 YYYY-Www");

  const year = Number(match[1]);
  const week = Number(match[2]);
  if (week < 1 || week > 53) {
    throw badRequest("VALIDATION_ERROR", "week 序号超出范围");
  }

  return dayjs(`${year}-01-04`).startOf("isoWeek").add(week - 1, "week");
}

/** 周复盘：统计一周的计划、执行、复盘与达成，并列出复盘明细 */
export async function getWeeklyDashboard(
  db: PgDb,
  weekInput?: string,
  now: number = Date.now(),
): Promise<WeeklyDashboard> {
  const start = resolveWeekStart(weekInput, now);
  const from = start.valueOf();
  const to = start.add(7, "day").valueOf() - 1;

  const planned = countOf(
    (
      await db
        .select({ n: count() })
        .from(items)
      .where(and(gte(items.createdAt, new Date(from)), lte(items.createdAt, new Date(to))))
    )[0],
  );

  const logsCount = countOf(
    (
      await db
        .select({ n: count() })
        .from(logs)
      .where(and(gte(logs.createdAt, new Date(from)), lte(logs.createdAt, new Date(to))))
    )[0],
  );

  const reviewRows = await db
    .select({ review: reviews, item: items })
    .from(reviews)
    .innerJoin(items, eq(reviews.itemId, items.id))
    .where(and(gte(reviews.createdAt, new Date(from)), lte(reviews.createdAt, new Date(to))))
    .orderBy(desc(reviews.createdAt));

  const achieved = reviewRows.filter((row) => row.review.achieved).length;

  const openActions = countOf(
    (
      await db.select({ n: count() }).from(actions).where(isNull(actions.convertedToItemId))
    )[0],
  );

  return {
    week: `${start.isoWeekYear()}-W${String(start.isoWeek()).padStart(2, "0")}`,
    period: { from, to },
    counts: {
      planned,
      logs: logsCount,
      reviews: reviewRows.length,
      achieved,
    },
    reviews: reviewRows.map((row) => ({
      review: toReview(row.review),
      item: toItem(row.item),
    })),
    openActions,
  };
}
