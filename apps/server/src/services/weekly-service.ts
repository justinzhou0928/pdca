import { and, count, desc, eq, gte, isNull, lte } from "drizzle-orm";
import dayjs, { type Dayjs } from "dayjs";
import isoWeek from "dayjs/plugin/isoWeek.js";
import { isoWeekStart, type WeeklyDashboard } from "@pdca/shared";
import type { PgDb } from "../db/pg/client.js";
import { actions, items, reviews } from "../db/pg/schema.js";
import { countOf, toItem, toReview } from "../lib/dto.js";
import { actorOf, loadActors } from "../lib/actors.js";
import { badRequest } from "../lib/errors.js";
import { getWeekStats } from "./week-stats-service.js";

dayjs.extend(isoWeek);

function resolveWeekStart(input: string | undefined, now: number): Dayjs {
  if (!input) return dayjs(isoWeekStart(now));

  const match = /^(\d{4})-W(\d{2})$/.exec(input);
  if (!match) throw badRequest("VALIDATION_ERROR", "week 格式应为 YYYY-Www");

  const year = Number(match[1]);
  const week = Number(match[2]);
  if (week < 1 || week > 53) {
    throw badRequest("VALIDATION_ERROR", "week 序号超出范围");
  }

  return dayjs(`${year}-01-04`).startOf("isoWeek").add(week - 1, "week");
}

/** 周检查：统计一周的计划、执行、检查与达成，并列出检查明细 */
export async function getWeeklyDashboard(
  db: PgDb,
  weekInput?: string,
  now: number = Date.now(),
): Promise<WeeklyDashboard> {
  const start = resolveWeekStart(weekInput, now);
  const from = start.valueOf();
  const to = start.add(7, "day").valueOf() - 1;

  const stats = await getWeekStats(db, { from, to });

  const reviewRows = await db
    .select({ review: reviews, item: items })
    .from(reviews)
    .innerJoin(items, eq(reviews.itemId, items.id))
    .where(and(gte(reviews.createdAt, new Date(from)), lte(reviews.createdAt, new Date(to))))
    .orderBy(desc(reviews.createdAt));

  const openActions = countOf(
    (
      await db.select({ n: count() }).from(actions).where(isNull(actions.convertedToItemId))
    )[0],
  );
  const actors = await loadActors(
    db,
    reviewRows.map((row) => row.review.createdBy),
  );

  return {
    week: `${start.isoWeekYear()}-W${String(start.isoWeek()).padStart(2, "0")}`,
    period: { from, to },
    counts: {
      planned: stats.planned,
      logs: stats.logs,
      reviews: stats.reviews,
      achieved: stats.achieved,
    },
    reviews: reviewRows.map((row) => ({
      review: toReview(row.review, actorOf(actors, row.review.createdBy)),
      item: toItem(row.item),
    })),
    openActions,
  };
}
