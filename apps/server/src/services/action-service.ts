import { desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { Action, ActionFilter, ActionWithSource, Item } from "@pdca/shared";
import type { PgDb } from "../db/pg/client.js";
import { actions, items, reviews } from "../db/pg/schema.js";
import { toAction, toItem } from "../lib/dto.js";
import { conflict, notFound } from "../lib/errors.js";

/** 某批复盘关联的改进项（事项详情、导出复用） */
export async function listActionsByReviewIds(
  db: PgDb,
  reviewIds: number[],
): Promise<Action[]> {
  if (reviewIds.length === 0) return [];
  const rows = await db
    .select()
    .from(actions)
    .where(inArray(actions.reviewId, reviewIds))
    .orderBy(desc(actions.createdAt));
  return rows.map(toAction);
}

/** 全局改进项池，带来源事项 */
export async function listActions(
  db: PgDb,
  filter: ActionFilter = "open",
): Promise<ActionWithSource[]> {
  const where =
    filter === "open"
      ? isNull(actions.convertedToItemId)
      : filter === "converted"
        ? isNotNull(actions.convertedToItemId)
        : undefined;

  const rows = await db
    .select({
      id: actions.id,
      reviewId: actions.reviewId,
      content: actions.content,
      convertedToItemId: actions.convertedToItemId,
      createdAt: actions.createdAt,
      itemId: reviews.itemId,
      itemTitle: items.title,
    })
    .from(actions)
    .innerJoin(reviews, eq(actions.reviewId, reviews.id))
    .innerJoin(items, eq(reviews.itemId, items.id))
    .where(where)
    .orderBy(desc(actions.createdAt));

  return rows.map((row) => ({ ...row, createdAt: row.createdAt.getTime() }));
}

/**
 * Act -> Plan：把改进项转为状态为 plan 的新事项。
 * 只能转换一次，转换后写回 convertedToItemId。
 * 调用方保证在 withTenant 事务内执行。
 */
export async function convertAction(
  db: PgDb,
  tenantId: string,
  actionId: number,
  now: Date = new Date(),
): Promise<{ action: Action; item: Item }> {
  const current = (
    await db.select().from(actions).where(eq(actions.id, actionId)).limit(1)
  )[0];
  if (!current) throw notFound("改进项不存在");
  if (current.convertedToItemId !== null) {
    throw conflict("ACTION_ALREADY_CONVERTED", "改进项已经转为事项");
  }

  const item = (
    await db
      .insert(items)
      .values({
        tenantId,
        title: current.content,
        goal: null,
        status: "plan",
        priority: 2,
        dueAt: null,
        tags: [],
        createdAt: now,
        updatedAt: now,
      })
      .returning()
  )[0];
  if (!item) throw notFound("事项创建失败");

  const updated = (
    await db
      .update(actions)
      .set({ convertedToItemId: item.id })
      .where(eq(actions.id, actionId))
      .returning()
  )[0];
  if (!updated) throw notFound("改进项不存在");

  return { action: toAction(updated), item: toItem(item) };
}
