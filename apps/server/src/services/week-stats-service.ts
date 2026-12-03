import { sql } from "drizzle-orm";
import { WEEK_MS, isoWeekStart } from "@pdca/shared";
import type { PgDb } from "../db/pg/client.js";
import { countOf } from "../lib/dto.js";

export interface WeekRange {
  from: number;
  to: number;
}

export interface WeekStats extends WeekRange {
  planned: number;
  logs: number;
  reviews: number;
  achieved: number;
  actions: number;
}

/** 本周一 0 点到周日 23:59:59.999。 */
export function weekRange(now: number = Date.now()): WeekRange {
  const from = isoWeekStart(now);
  return { from, to: from + WEEK_MS - 1 };
}

/**
 * 一周四个环节的统计口径只在这里实现一次。
 * 闭环侧栏与周检查页都从这里取数，避免两处各写一遍再慢慢分叉。
 */
export async function getWeekStats(db: PgDb, range: WeekRange): Promise<WeekStats> {
  const from = new Date(range.from);
  const to = new Date(range.to);

  // 五个计数用一条 SQL 的标量子查询完成，避免 5 次网络往返。
  // 显式带上项目过滤（与 RLS 同一 GUC）：即使连接误用 owner 角色绕过 RLS，
  // 统计也不会串项目；GUC 未设置时 current_setting 返回 NULL，计数为 0，安全侧倾。
  const tenant = sql`current_setting('app.project_id', true)::uuid`;
  const result = await db.execute<{
    planned: string;
    logs: string;
    reviews: string;
    achieved: string;
    actions: string;
  }>(sql`
    select
      (select count(*) from app.items
        where app.items.project_id = ${tenant}
          and app.items.created_at >= ${from} and app.items.created_at <= ${to}) as planned,
      (select count(*) from app.logs
        where app.logs.project_id = ${tenant}
          and app.logs.created_at >= ${from} and app.logs.created_at <= ${to}) as logs,
      (select count(*) from app.reviews
        where app.reviews.project_id = ${tenant}
          and app.reviews.created_at >= ${from} and app.reviews.created_at <= ${to}) as reviews,
      (select count(*) from app.reviews
        where app.reviews.project_id = ${tenant}
          and app.reviews.created_at >= ${from} and app.reviews.created_at <= ${to}
          and app.reviews.achieved) as achieved,
      (select count(*) from app.actions
        where app.actions.project_id = ${tenant}
          and app.actions.created_at >= ${from} and app.actions.created_at <= ${to}) as actions
  `);

  const row = result.rows[0];

  return {
    ...range,
    planned: countOf({ n: row?.planned }),
    logs: countOf({ n: row?.logs }),
    reviews: countOf({ n: row?.reviews }),
    achieved: countOf({ n: row?.achieved }),
    actions: countOf({ n: row?.actions }),
  };
}
