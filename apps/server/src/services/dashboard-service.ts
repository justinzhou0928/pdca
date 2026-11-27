import { and, asc, desc, eq, gte, isNotNull, isNull, lt, lte } from "drizzle-orm";
import { DAY_MS, startOfLocalDay, type TodayDashboard } from "@pdca/shared";
import dayjs from "dayjs";
import type { PgDb } from "../db/pg/client.js";
import { items } from "../db/pg/schema.js";
import { toItem } from "../lib/dto.js";
import { activeItemCondition } from "./item-service.js";

/**
 * 今日视图：覆盖逾期、今日到期、执行中三类。
 * 逾期按“早于今天 0 点”判定，今日到期包含当天全部时段。
 */
export async function getTodayDashboard(
  db: PgDb,
  now: number = Date.now(),
): Promise<TodayDashboard> {
  const dayStartMs = startOfLocalDay(now);
  const startOfDay = new Date(dayStartMs);
  const endOfDay = new Date(dayStartMs + DAY_MS - 1);

  // 「逾期」只收尚未开始且已过期的事项；执行中的过期事项留在「执行中」，靠截止时间标红体现。
  const overdue = await db
    .select()
    .from(items)
    .where(
      and(
        activeItemCondition,
        eq(items.status, "plan"),
        isNotNull(items.dueAt),
        lt(items.dueAt, startOfDay),
      ),
    )
    .orderBy(asc(items.dueAt));

  // 「今日到期」只收仍在计划中的事项；执行中的过期事项各自成组，避免同一条重复出现。
  const dueToday = await db
    .select()
    .from(items)
    .where(
      and(
        activeItemCondition,
        eq(items.status, "plan"),
        isNotNull(items.dueAt),
        gte(items.dueAt, startOfDay),
        lte(items.dueAt, endOfDay),
      ),
    )
    .orderBy(asc(items.priority), asc(items.dueAt));

  const doing = await db
    .select()
    .from(items)
    .where(and(activeItemCondition, eq(items.status, "doing")))
    .orderBy(desc(items.updatedAt), desc(items.id));

  // 快速新建但还没排期的计划：给它们一个“未安排”入口，避免创建后从今日页消失。
  const unscheduled = await db
    .select()
    .from(items)
    .where(and(activeItemCondition, eq(items.status, "plan"), isNull(items.dueAt)))
    .orderBy(desc(items.updatedAt), desc(items.id));

  return {
    date: dayjs(now).format("YYYY-MM-DD"),
    overdue: overdue.map(toItem),
    dueToday: dueToday.map(toItem),
    doing: doing.map(toItem),
    unscheduled: unscheduled.map(toItem),
    counts: {
      overdue: overdue.length,
      dueToday: dueToday.length,
      doing: doing.length,
      unscheduled: unscheduled.length,
    },
  };
}
