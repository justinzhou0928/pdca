import { and, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import type { Action, ActionFilter, ActionWithSource, Item, PageResult } from "@pdca/shared";
import type { PgDb } from "../db/pg/client.js";
import { actions, items, reviews } from "../db/pg/schema.js";
import { actorOf, loadActors } from "../lib/actors.js";
import { toAction, toItem } from "../lib/dto.js";
import { conflict, notFound } from "../lib/errors.js";
import {
  decodeCursor,
  encodeCursor,
  keysetCondition,
  resolveLimit,
  toPage,
} from "../lib/pagination.js";

/** 某批检查关联的改进项（事项详情、导出复用） */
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
  const actors = await loadActors(
    db,
    rows.flatMap((row) => [row.createdBy, row.updatedBy]),
  );
  return rows.map((row) =>
    toAction(row, actorOf(actors, row.createdBy), actorOf(actors, row.updatedBy)),
  );
}

function filterCondition(filter: ActionFilter): SQL | undefined {
  if (filter === "open") return isNull(actions.convertedToItemId);
  if (filter === "converted") return isNotNull(actions.convertedToItemId);
  return undefined;
}

/** 改进项分页，同样按 createdAt + id 键集分页。 */
export async function listActionsPage(
  db: PgDb,
  filter: ActionFilter = "open",
  limitRaw?: number,
  cursorRaw?: string,
): Promise<PageResult<ActionWithSource>> {
  const limit = resolveLimit(limitRaw);
  const cursor = decodeCursor(cursorRaw);
  const filterWhere = filterCondition(filter);

  const cursorCondition = keysetCondition(actions.createdAt, actions.id, cursor);

  const pageConditions = [filterWhere, cursorCondition].filter(
    (condition): condition is SQL => condition !== undefined,
  );

  const rows = await db
    .select({
      id: actions.id,
      reviewId: actions.reviewId,
      content: actions.content,
      convertedToItemId: actions.convertedToItemId,
      createdBy: actions.createdBy,
      updatedBy: actions.updatedBy,
      createdAt: actions.createdAt,
      itemId: reviews.itemId,
      itemTitle: items.title,
    })
    .from(actions)
    .innerJoin(reviews, eq(actions.reviewId, reviews.id))
    .innerJoin(items, eq(reviews.itemId, items.id))
    .where(pageConditions.length > 0 ? and(...pageConditions) : undefined)
    .orderBy(desc(actions.createdAt), desc(actions.id))
    .limit(limit + 1);

  const actors = await loadActors(
    db,
    rows.flatMap((row) => [row.createdBy, row.updatedBy]),
  );

  return toPage(
    rows.map((row) => ({
      ...row,
      createdBy: actorOf(actors, row.createdBy),
      updatedBy: actorOf(actors, row.updatedBy),
      createdAt: row.createdAt.getTime(),
    })),
    limit,
    (row) => encodeCursor(row.createdAt, row.id),
  );
}

/**
 * Act -> Plan：把改进项转为状态为 plan 的新事项。
 * 只能转换一次，转换后写回 convertedToItemId。
 * 调用方保证在 withProject 事务内执行。
 */
export async function convertAction(
  db: PgDb,
  projectId: string,
  actionId: number,
  now: Date = new Date(),
): Promise<{ action: Action; item: Item }> {
  const current = (
    await db
      .select()
      .from(actions)
      .where(eq(actions.id, actionId))
      .limit(1)
      .for("update")
  )[0];
  if (!current) throw notFound("改进项不存在");
  if (current.convertedToItemId !== null) {
    throw conflict("ACTION_ALREADY_CONVERTED", "改进项已经转为事项");
  }

  const item = (
    await db
      .insert(items)
      .values({
        projectId,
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
      .set({
        convertedToItemId: item.id,
        updatedBy: sql`nullif(current_setting('app.user_id', true), '')`,
      })
      .where(eq(actions.id, actionId))
      .returning()
  )[0];
  if (!updated) throw notFound("改进项不存在");

  const actors = await loadActors(db, [updated.createdBy, updated.updatedBy]);
  return {
    action: toAction(
      updated,
      actorOf(actors, updated.createdBy),
      actorOf(actors, updated.updatedBy),
    ),
    item: toItem(item),
  };
}
