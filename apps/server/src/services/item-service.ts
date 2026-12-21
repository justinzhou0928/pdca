import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  ilike,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import dayjs from "dayjs";
import type {
  CreateItemInput,
  Item,
  ItemDetail,
  PageResult,
  UpdateItemInput,
} from "@pdca/shared";
import type { PgDb } from "../db/pg/client.js";
import {
  items,
  logs,
  reviews,
  type ItemRow,
  type NewItemRow,
} from "../db/pg/schema.js";
import { toItem, toLog, toReview } from "../lib/dto.js";
import { actorOf, loadActors } from "../lib/actors.js";
import { listActionsByReviewIds } from "./action-service.js";
import { planStatsByItem } from "./plan-stats.js";
import { conflict, invalidTransition, notFound, badRequest } from "../lib/errors.js";
import type { ListItemsQuery } from "../lib/validation.js";
import {
  decodeCursor,
  encodeCursor,
  keysetCondition,
  resolveLimit,
  toPage,
} from "../lib/pagination.js";

export async function requireItemRow(db: PgDb, itemId: number): Promise<ItemRow> {
  const rows = await db.select().from(items).where(eq(items.id, itemId)).limit(1);
  const row = rows[0];
  if (!row) throw notFound("事项不存在");
  return row;
}

/** 写操作先锁事项行，避免检查/归档/记录互相踩状态。 */
async function requireItemRowForUpdate(db: PgDb, itemId: number): Promise<ItemRow> {
  const rows = await db
    .select()
    .from(items)
    .where(eq(items.id, itemId))
    .limit(1)
    .for("update");
  const row = rows[0];
  if (!row) throw notFound("事项不存在");
  return row;
}

function assertNotArchived(row: ItemRow): void {
  if (row.archivedAt !== null) {
    throw conflict("ARCHIVED_ITEM", "已归档事项不能再修改");
  }
}

export async function createItem(
  db: PgDb,
  projectId: string,
  input: CreateItemInput,
): Promise<Item> {
  const now = new Date();
  const rows = await db
    .insert(items)
    .values({
      projectId,
      title: input.title,
      goal: input.goal ?? null,
      status: "plan",
      priority: input.priority ?? 2,
      dueAt: input.dueAt === undefined || input.dueAt === null ? null : new Date(input.dueAt),
      tags: input.tags ?? [],
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  const row = rows[0];
  if (!row) throw notFound("事项创建失败");
  return toItem(row);
}

/** 列表筛选条件集中在一处，分页与非分页查询共用，避免两套规则漂移。 */
function buildItemConditions(query: ListItemsQuery): SQL[] {
  const conditions: SQL[] = [];
  const archivedMode =
    query.archived ?? (query.includeArchived === "true" ? "include" : "exclude");

  if (archivedMode === "exclude") conditions.push(isNull(items.archivedAt));
  if (archivedMode === "only") conditions.push(isNotNull(items.archivedAt));

  if (query.status) {
    conditions.push(eq(items.status, query.status));
  }
  if (query.priority) {
    conditions.push(eq(items.priority, query.priority));
  }
  if (query.tag) {
    conditions.push(sql`${items.tags} @> ${JSON.stringify([query.tag])}::jsonb`);
  }
  if (query.due === "today") {
    const start = dayjs().startOf("day").toDate();
    const end = dayjs().endOf("day").toDate();
    conditions.push(isNotNull(items.dueAt), gte(items.dueAt, start), lte(items.dueAt, end));
  }
  if (query.q) {
    const escaped = query.q.replace(/[\\%_]/g, "\\$&");
    const keyword = `%${escaped}%`;
    const search = or(ilike(items.title, keyword), ilike(items.goal, keyword));
    if (search) conditions.push(search);
  }
  if (query.from !== undefined) conditions.push(gte(items.updatedAt, new Date(query.from)));
  if (query.to !== undefined) conditions.push(lte(items.updatedAt, new Date(query.to)));

  return conditions;
}

type ItemSort = NonNullable<ListItemsQuery["sort"]>;

function itemOrderBy(sort: ItemSort): SQL[] {
  if (sort === "due") return [asc(items.dueAt), asc(items.id)];
  if (sort === "priority") return [asc(items.priority), asc(items.id)];
  return [desc(items.updatedAt), desc(items.id)];
}

interface ItemPageCursor {
  id: number;
  sort: ItemSort;
  time?: number;
  due?: number | null;
  priority?: number;
}

function encodeItemCursor(sort: ItemSort, item: Item): string {
  if (sort === "due") {
    const due = item.dueAt === null ? "null" : String(item.dueAt);
    return Buffer.from(`due:${due}:${item.id}`, "utf8").toString("base64url");
  }
  if (sort === "priority") {
    return Buffer.from(`priority:${item.priority}:${item.id}`, "utf8").toString("base64url");
  }
  return encodeCursor(item.updatedAt, item.id);
}

function decodeItemCursor(sort: ItemSort, raw: string | undefined): ItemPageCursor | null {
  if (!raw) return null;

  if (sort === "updated") {
    const cursor = decodeCursor(raw);
    return cursor ? { ...cursor, sort } : null;
  }

  const text = Buffer.from(raw, "base64url").toString("utf8");
  if (sort === "due") {
    const match = /^due:(null|\d{10,16}):(\d+)$/.exec(text);
    if (!match) throw badRequest("VALIDATION_ERROR", "分页游标不合法");
    const due = match[1] === "null" ? null : Number(match[1]);
    const id = Number(match[2]);
    if (!Number.isSafeInteger(id) || (due !== null && !Number.isSafeInteger(due))) {
      throw badRequest("VALIDATION_ERROR", "分页游标不合法");
    }
    return { sort, due, id };
  }

  const match = /^priority:([1-3]):(\d+)$/.exec(text);
  if (!match) throw badRequest("VALIDATION_ERROR", "分页游标不合法");
  const priority = Number(match[1]);
  const id = Number(match[2]);
  if (!Number.isSafeInteger(id)) throw badRequest("VALIDATION_ERROR", "分页游标不合法");
  return { sort, priority, id };
}

function itemCursorCondition(
  sort: ItemSort,
  cursor: ItemPageCursor | null,
): SQL | undefined {
  if (!cursor) return undefined;
  if (sort === "updated") {
    return keysetCondition(items.updatedAt, items.id, { time: cursor.time!, id: cursor.id });
  }
  if (sort === "priority") {
    return or(
      gt(items.priority, cursor.priority!),
      and(eq(items.priority, cursor.priority!), gt(items.id, cursor.id)),
    );
  }
  if (cursor.due === null || cursor.due === undefined) {
    return and(isNull(items.dueAt), gt(items.id, cursor.id));
  }
  const at = new Date(cursor.due);
  return or(
    and(isNotNull(items.dueAt), gt(items.dueAt, at)),
    and(eq(items.dueAt, at), gt(items.id, cursor.id)),
    isNull(items.dueAt),
  );
}

/**
 * 分页列表：默认按 updatedAt + id 键集分页；截止/优先级排序使用各自的游标。
 * 多取一条用于判断是否存在下一页。
 */
export async function listItemsPage(
  db: PgDb,
  query: ListItemsQuery,
): Promise<PageResult<Item>> {
  const conditions = buildItemConditions(query);
  const limit = resolveLimit(query.limit);
  const sort: ItemSort = query.sort ?? "updated";
  const cursor = decodeItemCursor(sort, query.cursor);

  const cursorCondition = itemCursorCondition(sort, cursor);

  const pageConditions =
    cursorCondition === undefined ? conditions : [...conditions, cursorCondition];
  const where = pageConditions.length > 0 ? and(...pageConditions) : undefined;

  const rows = await db
    .select()
    .from(items)
    .where(where)
    .orderBy(...itemOrderBy(sort))
    .limit(limit + 1);

  const page = toPage(
    rows.map(toItem),
    limit,
    (item) => encodeItemCursor(sort, item),
  );
  const stats = await planStatsByItem(
    db,
    page.items.map((item) => item.id),
  );
  return {
    ...page,
    items: page.items.map((item) => {
      const stat = stats.get(item.id);
      return stat ? { ...item, planTotal: stat.total, planDone: stat.done } : item;
    }),
  };
}

export async function getItemDetail(db: PgDb, itemId: number): Promise<ItemDetail> {
  const row = await requireItemRow(db, itemId);

  const logRows = await db
    .select()
    .from(logs)
    .where(eq(logs.itemId, itemId))
    .orderBy(desc(logs.createdAt), desc(logs.id));

  const reviewRows = await db
    .select()
    .from(reviews)
    .where(eq(reviews.itemId, itemId))
    .orderBy(desc(reviews.createdAt));

  const reviewIds = reviewRows.map((review) => review.id);
  const actors = await loadActors(db, [
    ...logRows.flatMap((log) => [log.createdBy, log.updatedBy]),
    ...reviewRows.map((review) => review.createdBy),
  ]);

  return {
    ...toItem(row),
    logs: logRows.map((log) =>
      toLog(log, actorOf(actors, log.createdBy), actorOf(actors, log.updatedBy)),
    ),
    reviews: reviewRows.map((review) =>
      toReview(review, actorOf(actors, review.createdBy)),
    ),
    actions: await listActionsByReviewIds(db, reviewIds),
  };
}

export async function updateItem(
  db: PgDb,
  itemId: number,
  input: UpdateItemInput,
): Promise<Item> {
  const current = await requireItemRowForUpdate(db, itemId);
  assertNotArchived(current);

  if (current.status === "done") {
    throw invalidTransition("已完成事项已封存，不能再修改");
  }

  const patch: Partial<NewItemRow> = { updatedAt: new Date() };

  if (input.title !== undefined) patch.title = input.title;
  if (input.goal !== undefined) patch.goal = input.goal;
  if (input.priority !== undefined) patch.priority = input.priority;
  if (input.dueAt !== undefined) {
    patch.dueAt = input.dueAt === null ? null : new Date(input.dueAt);
  }
  if (input.tags !== undefined) patch.tags = input.tags;

  const rows = await db
    .update(items)
    .set(patch)
    .where(eq(items.id, itemId))
    .returning();
  const row = rows[0];
  if (!row) throw notFound("事项不存在");
  return toItem(row);
}

/** Plan -> Do */
export async function startItem(db: PgDb, itemId: number): Promise<Item> {
  const current = await requireItemRowForUpdate(db, itemId);
  assertNotArchived(current);

  if (current.status !== "plan") {
    throw invalidTransition(`当前状态为 ${current.status}，只有计划中的事项可以开始执行`);
  }

  const rows = await db
    .update(items)
    .set({ status: "doing", updatedAt: new Date() })
    .where(eq(items.id, itemId))
    .returning();

  const row = rows[0];
  if (!row) throw notFound("事项不存在");
  return toItem(row);
}

/** 任意非 done 状态可归档 */
export async function archiveItem(db: PgDb, itemId: number): Promise<Item> {
  const current = await requireItemRowForUpdate(db, itemId);

  if (current.archivedAt !== null) {
    throw conflict("ALREADY_ARCHIVED", "事项已归档");
  }
  if (current.status === "done") {
    throw invalidTransition("已完成的事项不需要归档");
  }

  const now = new Date();
  const rows = await db
    .update(items)
    .set({ archivedAt: now, updatedAt: now })
    .where(eq(items.id, itemId))
    .returning();

  const row = rows[0];
  if (!row) throw notFound("事项不存在");
  return toItem(row);
}

/** 归档恢复：清空 archivedAt，状态回到归档前 */
export async function restoreItem(db: PgDb, itemId: number): Promise<Item> {
  const current = await requireItemRowForUpdate(db, itemId);

  if (current.archivedAt === null) {
    throw invalidTransition("事项未归档，无需恢复");
  }

  const now = new Date();
  const rows = await db
    .update(items)
    .set({ archivedAt: null, updatedAt: now })
    .where(eq(items.id, itemId))
    .returning();

  const row = rows[0];
  if (!row) throw notFound("事项不存在");
  return toItem(row);
}

/** 供 dashboard 复用：活跃（未归档且未完成）条件 */
export const activeItemCondition = and(isNull(items.archivedAt), ne(items.status, "done"));

// 执行记录拆在 log-service，保留原导出面，避免调用方与测试同时改签名。
export { addLog, deleteLog, listLogs, updateLog } from "./log-service.js";
