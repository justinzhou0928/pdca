import {
  and,
  asc,
  desc,
  eq,
  gte,
  isNotNull,
  isNull,
  like,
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
  Log,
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
import { listActionsByReviewIds } from "./action-service.js";
import { conflict, invalidTransition, notFound } from "../lib/errors.js";
import type { CreateLogBody, ListItemsQuery } from "../lib/validation.js";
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

function assertNotArchived(row: ItemRow): void {
  if (row.archivedAt !== null) {
    throw conflict("ARCHIVED_ITEM", "已归档事项不能再修改");
  }
}

export async function createItem(
  db: PgDb,
  tenantId: string,
  input: CreateItemInput,
): Promise<Item> {
  const now = new Date();
  const rows = await db
    .insert(items)
    .values({
      tenantId,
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
  if (query.tag) {
    conditions.push(sql`${items.tags} @> ${JSON.stringify([query.tag])}::jsonb`);
  }
  if (query.due === "today") {
    const start = dayjs().startOf("day").toDate();
    const end = dayjs().endOf("day").toDate();
    conditions.push(isNotNull(items.dueAt), gte(items.dueAt, start), lte(items.dueAt, end));
  }
  if (query.q) {
    const keyword = `%${query.q}%`;
    const search = or(like(items.title, keyword), like(items.goal, keyword));
    if (search) conditions.push(search);
  }
  if (query.from !== undefined) conditions.push(gte(items.updatedAt, new Date(query.from)));
  if (query.to !== undefined) conditions.push(lte(items.updatedAt, new Date(query.to)));

  return conditions;
}

/**
 * 分页列表：按 updatedAt + id 做键集分页，禁止偏移分页带来的重复与漏行。
 * 多取一条用于判断是否存在下一页，total 用同一组筛选条件单独统计。
 */
export async function listItemsPage(
  db: PgDb,
  query: ListItemsQuery,
): Promise<PageResult<Item>> {
  const conditions = buildItemConditions(query);
  const limit = resolveLimit(query.limit);
  const cursor = decodeCursor(query.cursor);

  const cursorCondition = keysetCondition(items.updatedAt, items.id, cursor);

  const pageConditions =
    cursorCondition === undefined ? conditions : [...conditions, cursorCondition];
  const where = pageConditions.length > 0 ? and(...pageConditions) : undefined;

  const rows = await db
    .select()
    .from(items)
    .where(where)
    .orderBy(desc(items.updatedAt), desc(items.id))
    .limit(limit + 1);

  return toPage(
    rows.map(toItem),
    limit,
    (item) => encodeCursor(item.updatedAt, item.id),
  );
}

export async function getItemDetail(db: PgDb, itemId: number): Promise<ItemDetail> {
  const row = await requireItemRow(db, itemId);

  const logRows = await db
    .select()
    .from(logs)
    .where(eq(logs.itemId, itemId))
    .orderBy(asc(logs.createdAt));

  const reviewRows = await db
    .select()
    .from(reviews)
    .where(eq(reviews.itemId, itemId))
    .orderBy(desc(reviews.createdAt));

  const reviewIds = reviewRows.map((review) => review.id);

  return {
    ...toItem(row),
    logs: logRows.map(toLog),
    reviews: reviewRows.map(toReview),
    actions: await listActionsByReviewIds(db, reviewIds),
  };
}

export async function updateItem(
  db: PgDb,
  itemId: number,
  input: UpdateItemInput,
): Promise<Item> {
  const current = await requireItemRow(db, itemId);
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
  const current = await requireItemRow(db, itemId);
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
  const current = await requireItemRow(db, itemId);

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

export async function addLog(
  db: PgDb,
  tenantId: string,
  itemId: number,
  input: CreateLogBody,
): Promise<Log> {
  const current = await requireItemRow(db, itemId);
  assertNotArchived(current);

  if (current.status !== "doing") {
    throw invalidTransition(
      current.status === "plan"
        ? "计划中的事项请先开始执行，再记录执行"
        : current.status === "done"
          ? "已完成事项的执行记录已封存，不能再添加"
          : "当前状态不能添加执行记录",
    );
  }

  const rows = await db
    .insert(logs)
    .values({
      tenantId,
      itemId,
      content: input.content,
      minutes: input.minutes ?? null,
      createdAt: input.createdAt !== undefined ? new Date(input.createdAt) : new Date(),
    })
    .returning();

  const row = rows[0];
  if (!row) throw notFound("执行记录创建失败");
  return toLog(row);
}

export async function listLogs(db: PgDb, itemId: number): Promise<Log[]> {
  await requireItemRow(db, itemId);
  const rows = await db
    .select()
    .from(logs)
    .where(eq(logs.itemId, itemId))
    .orderBy(asc(logs.createdAt));
  return rows.map(toLog);
}

/** 归档恢复：清空 archivedAt，状态回到归档前 */
export async function restoreItem(db: PgDb, itemId: number): Promise<Item> {
  const current = await requireItemRow(db, itemId);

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
