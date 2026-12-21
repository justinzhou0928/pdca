import { inArray, sql } from "drizzle-orm";
import type { PgDb } from "../db/pg/client.js";
import { planNodes } from "../db/pg/schema.js";

export interface PlanStats {
  total: number;
  done: number;
}

/**
 * 列表附带方案进度（plan 行口径）：单次 group by 聚合，不 join 防行膨胀。
 * 从 plan-node-service 拆出，避免事项列表查询与树写操作互相牵连。
 */
export async function planStatsByItem(db: PgDb, itemIds: number[]): Promise<Map<number, PlanStats>> {
  if (itemIds.length === 0) return new Map();
  const rows = await db
    .select({
      itemId: planNodes.itemId,
      total: sql<number>`count(*) filter (where ${planNodes.kind} = 'plan')::int`,
      done: sql<number>`count(*) filter (where ${planNodes.kind} = 'plan' and ${planNodes.done})::int`,
    })
    .from(planNodes)
    .where(inArray(planNodes.itemId, itemIds))
    .groupBy(planNodes.itemId);
  return new Map(rows.map((row) => [row.itemId, { total: row.total, done: row.done }]));
}
