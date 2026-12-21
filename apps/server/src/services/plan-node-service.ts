import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type {
  CreatePlanNodeInput,
  Log,
  PlanMutationResult,
  PlanNode,
  ReorderPlanNodesInput,
  UpdatePlanNodeInput,
} from "@pdca/shared";
import type { PgDb } from "../db/pg/client.js";
import {
  items,
  logs,
  planNodes,
  type ItemRow,
  type LogRow,
  type PlanNodeRow,
} from "../db/pg/schema.js";
import { actorOf, loadActors } from "../lib/actors.js";
import { assemblePlanTree, toLog, toPlanNode } from "../lib/dto.js";
import { badRequest, conflict, invalidTransition, notFound } from "../lib/errors.js";

/**
 * P：方案与节点（两级分支树）。
 * 节点=主标题（parent_id null），方案=可勾选条目；节点完成态由子方案推导。
 * 所有写操作：锁事项行 -> 状态校验 -> 变更 -> 同事务自动留痕执行记录 -> 返回最新整树。
 */

async function lockItem(db: PgDb, itemId: number): Promise<ItemRow> {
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

function assertTreeEditable(row: ItemRow): void {
  if (row.archivedAt !== null) throw conflict("ARCHIVED_ITEM", "已归档事项不能再修改方案");
  if (row.status === "done") throw invalidTransition("已完成事项已封存，不能再修改方案与节点");
}

async function touchItem(db: PgDb, itemId: number, now: Date): Promise<void> {
  await db.update(items).set({ updatedAt: now }).where(eq(items.id, itemId));
}

async function insertNodeLog(
  db: PgDb,
  projectId: string,
  itemId: number,
  planNodeId: number | null,
  content: string,
  now: Date,
): Promise<LogRow> {
  const rows = await db
    .insert(logs)
    .values({
      projectId,
      itemId,
      content,
      minutes: null,
      kind: "node",
      planNodeId,
      createdAt: now,
    })
    .returning();
  const row = rows[0];
  if (!row) throw notFound("执行记录写入失败");
  return row;
}

function truncateTitle(value: string): string {
  return value.length > 30 ? `${value.slice(0, 30)}…` : value;
}

/** 错别字级编辑（等长且差异 ≤2 字符）不写日志，防执行记录刷屏。 */
function isTrivialEdit(previous: string, next: string): boolean {
  if (previous === next) return true;
  if (next.length < 6 || previous.length !== next.length) return false;
  let diff = 0;
  for (let i = 0; i < previous.length; i += 1) {
    if (previous[i] !== next[i]) diff += 1;
    if (diff > 2) return false;
  }
  return true;
}

async function fetchFlatNodes(db: PgDb, itemId: number): Promise<PlanNodeRow[]> {
  return db
    .select()
    .from(planNodes)
    .where(eq(planNodes.itemId, itemId))
    .orderBy(asc(planNodes.position), asc(planNodes.id));
}

async function buildTree(db: PgDb, itemId: number): Promise<PlanNode[]> {
  const rows = await fetchFlatNodes(db, itemId);
  const actors = await loadActors(
    db,
    rows.flatMap((row) => [row.createdBy, row.updatedBy]),
  );
  return assemblePlanTree(
    rows.map((row) => toPlanNode(row, actorOf(actors, row.createdBy), actorOf(actors, row.updatedBy))),
  );
}

async function withLogActors(db: PgDb, dbLogs: LogRow[]): Promise<Log[]> {
  const actors = await loadActors(db, dbLogs.map((row) => row.createdBy));
  return dbLogs.map((row) => toLog(row, actorOf(actors, row.createdBy), null));
}

async function requireNodeRow(db: PgDb, itemId: number, nodeId: number): Promise<PlanNodeRow> {
  const rows = await db
    .select()
    .from(planNodes)
    .where(and(eq(planNodes.id, nodeId), eq(planNodes.itemId, itemId)))
    .limit(1);
  const row = rows[0];
  if (!row) throw notFound("节点不存在");
  return row;
}

async function nextPosition(db: PgDb, itemId: number, parentId: number | null): Promise<number> {
  const condition = parentId === null
    ? and(eq(planNodes.itemId, itemId), sql`${planNodes.parentId} is null`)
    : and(eq(planNodes.itemId, itemId), eq(planNodes.parentId, parentId));
  const rows = await db
    .select({ max: sql<number | null>`max(${planNodes.position})` })
    .from(planNodes)
    .where(condition);
  return (rows[0]?.max ?? 0) + 1;
}

/** 返回某节点下全部方案行（按 position）。 */
async function childPlans(db: PgDb, nodeId: number): Promise<PlanNodeRow[]> {
  return db
    .select()
    .from(planNodes)
    .where(and(eq(planNodes.parentId, nodeId), eq(planNodes.kind, "plan")))
    .orderBy(asc(planNodes.position), asc(planNodes.id));
}

const updatedBySql = sql`nullif(current_setting('app.user_id', true), '')`;

export async function getPlanTree(db: PgDb, itemId: number): Promise<PlanNode[]> {
  const exists = await db.select({ id: items.id }).from(items).where(eq(items.id, itemId)).limit(1);
  if (!exists[0]) throw notFound("事项不存在");
  return buildTree(db, itemId);
}

export async function createPlanNode(
  db: PgDb,
  projectId: string,
  itemId: number,
  input: CreatePlanNodeInput,
  now: Date = new Date(),
): Promise<PlanMutationResult> {
  const item = await lockItem(db, itemId);
  assertTreeEditable(item);

  const title = input.title.trim();
  let parentId: number | null = null;
  let parentNodeTitle = "";

  if (input.kind === "plan") {
    const parent = await requireNodeRow(db, itemId, input.parentId as number);
    if (parent.kind !== "node") throw badRequest("VALIDATION_ERROR", "方案只能挂在节点下");
    parentId = parent.id;
    parentNodeTitle = parent.title;
  }

  const position = await nextPosition(db, itemId, parentId);
  const inserted = await db
    .insert(planNodes)
    .values({
      projectId,
      itemId,
      parentId,
      kind: input.kind,
      title,
      position,
      done: false,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  const row = inserted[0];
  if (!row) throw notFound("节点创建失败");

  const content =
    input.kind === "node"
      ? `＋ 新增节点「${truncateTitle(title)}」`
      : `＋ 新增方案「${truncateTitle(title)}」（节点「${truncateTitle(parentNodeTitle)}」）`;
  const createdLog = await insertNodeLog(db, projectId, itemId, row.id, content, now);
  await touchItem(db, itemId, now);

  return { tree: await buildTree(db, itemId), logs: await withLogActors(db, [createdLog]) };
}

/** 节点行勾选=批量开关其全部方案；方案行勾选=单条完成/取消。 */
export async function updatePlanNode(
  db: PgDb,
  projectId: string,
  itemId: number,
  nodeId: number,
  input: UpdatePlanNodeInput,
  now: Date = new Date(),
): Promise<PlanMutationResult> {
  const item = await lockItem(db, itemId);
  assertTreeEditable(item);
  const target = await requireNodeRow(db, itemId, nodeId);

  const createdLogs: LogRow[] = [];

  if (input.title !== undefined) {
    const title = input.title.trim();
    if (title !== target.title) {
      await db
        .update(planNodes)
        .set({ title, updatedAt: now, updatedBy: updatedBySql })
        .where(eq(planNodes.id, target.id));
      if (!isTrivialEdit(target.title, title)) {
        const label = target.kind === "node" ? "节点" : "方案";
        createdLogs.push(
          await insertNodeLog(
            db,
            projectId,
            itemId,
            target.id,
            `✎ 调整${label}「${truncateTitle(target.title)}」→「${truncateTitle(title)}」`,
            now,
          ),
        );
      }
    }
  }

  if (input.done !== undefined) {
    if (target.kind === "node") {
      createdLogs.push(...(await toggleWholeNode(db, projectId, itemId, target, input.done, now)));
    } else {
      createdLogs.push(...(await togglePlan(db, projectId, itemId, target, input.done, now)));
    }
  }

  await touchItem(db, itemId, now);
  return { tree: await buildTree(db, itemId), logs: await withLogActors(db, createdLogs) };
}

async function togglePlan(
  db: PgDb,
  projectId: string,
  itemId: number,
  row: PlanNodeRow,
  done: boolean,
  now: Date,
): Promise<LogRow[]> {
  if (row.done === done) return [];
  await db
    .update(planNodes)
    .set({ done, doneAt: done ? now : null, updatedAt: now, updatedBy: updatedBySql })
    .where(eq(planNodes.id, row.id));

  const parent = row.parentId === null ? null : await requireNodeRow(db, itemId, row.parentId);
  const parentNode = parent ? `（节点「${truncateTitle(parent.title)}」）` : "";
  const created: LogRow[] = [
    await insertNodeLog(
      db,
      projectId,
      itemId,
      row.id,
      done ? `✔ 完成方案「${truncateTitle(row.title)}」${parentNode}` : `↩ 取消完成方案「${truncateTitle(row.title)}」`,
      now,
    ),
  ];

  if (done && parent) {
    const siblings = await childPlans(db, parent.id);
    if (siblings.length > 0 && siblings.every((sibling) => sibling.done)) {
      created.push(
        await insertNodeLog(
          db,
          projectId,
          itemId,
          parent.id,
          `✔ 节点「${truncateTitle(parent.title)}」全部方案完成`,
          now,
        ),
      );
    }
  }
  return created;
}

async function toggleWholeNode(
  db: PgDb,
  projectId: string,
  itemId: number,
  node: PlanNodeRow,
  done: boolean,
  now: Date,
): Promise<LogRow[]> {
  const children = await childPlans(db, node.id);
  if (children.length === 0) {
    throw conflict("INVALID_STATE_TRANSITION", "节点下还没有方案，请先添加方案再勾选节点");
  }
  const pending = children.filter((child) => child.done !== done);
  if (pending.length === 0) return [];

  await db
    .update(planNodes)
    .set({ done, doneAt: done ? now : null, updatedAt: now, updatedBy: updatedBySql })
    .where(inArray(planNodes.id, pending.map((child) => child.id)));

  const content = done
    ? `✔ 批量完成节点「${truncateTitle(node.title)}」的 ${pending.length} 条方案`
    : `↩ 取消节点「${truncateTitle(node.title)}」的全部方案`;
  return [await insertNodeLog(db, projectId, itemId, node.id, content, now)];
}

export async function deletePlanNode(
  db: PgDb,
  projectId: string,
  itemId: number,
  nodeId: number,
  now: Date = new Date(),
): Promise<PlanMutationResult> {
  const item = await lockItem(db, itemId);
  assertTreeEditable(item);
  const target = await requireNodeRow(db, itemId, nodeId);

  let content: string;
  if (target.kind === "node") {
    const children = await childPlans(db, target.id);
    const suffix = children.length > 0 ? `（含 ${children.length} 条方案）` : "";
    content = `－ 删除节点「${truncateTitle(target.title)}」${suffix}`;
  } else {
    const parent = target.parentId === null ? null : await requireNodeRow(db, itemId, target.parentId);
    const parentNode = parent ? `（节点「${truncateTitle(parent.title)}」）` : "";
    content = `－ 删除方案「${truncateTitle(target.title)}」${parentNode}`;
  }

  await db.delete(planNodes).where(eq(planNodes.id, target.id));
  const createdLog = await insertNodeLog(db, projectId, itemId, null, content, now);
  await touchItem(db, itemId, now);

  return { tree: await buildTree(db, itemId), logs: await withLogActors(db, [createdLog]) };
}

/** 同级重排：parentId=null 重排节点层，否则重排该节点下的方案。不写日志。 */
export async function reorderPlanNodes(
  db: PgDb,
  itemId: number,
  input: ReorderPlanNodesInput,
  now: Date = new Date(),
): Promise<PlanMutationResult> {
  const item = await lockItem(db, itemId);
  assertTreeEditable(item);

  const expectedKind = input.parentId === null ? "node" : "plan";
  if (input.parentId !== null) {
    const parent = await requireNodeRow(db, itemId, input.parentId);
    if (parent.kind !== "node") throw badRequest("VALIDATION_ERROR", "parentId 必须是节点");
  }

  // 重排语义是整层覆盖：传入数量必须等于该层实际数量，防止部分列表悄悄改写位次。
  const siblingCondition =
    input.parentId === null
      ? and(eq(planNodes.itemId, itemId), isNull(planNodes.parentId), eq(planNodes.kind, "node"))
      : and(eq(planNodes.itemId, itemId), eq(planNodes.parentId, input.parentId), eq(planNodes.kind, "plan"));
  const siblings = await db.select({ id: planNodes.id }).from(planNodes).where(siblingCondition);
  if (siblings.length !== input.orderedIds.length) {
    throw badRequest("VALIDATION_ERROR", "重排必须覆盖该层全部条目");
  }

  const rows = await db
    .select()
    .from(planNodes)
    .where(and(eq(planNodes.itemId, itemId), inArray(planNodes.id, input.orderedIds)));
  if (rows.length !== input.orderedIds.length) throw badRequest("VALIDATION_ERROR", "重排列表与实际数据不一致");
  for (const row of rows) {
    const sameParent = input.parentId === null ? row.parentId === null : row.parentId === input.parentId;
    if (!sameParent || row.kind !== expectedKind) {
      throw badRequest("VALIDATION_ERROR", "重排列表包含非同级条目");
    }
  }

  for (let index = 0; index < input.orderedIds.length; index += 1) {
    await db
      .update(planNodes)
      .set({ position: index + 1, updatedAt: now, updatedBy: updatedBySql })
      .where(eq(planNodes.id, input.orderedIds[index] as number));
  }
  await touchItem(db, itemId, now);

  return { tree: await buildTree(db, itemId), logs: [] };
}
