import { asc } from "drizzle-orm";
import type { ExportPayload } from "@pdca/shared";
import type { PgDb } from "../db/pg/client.js";
import { actions, items, logs, planNodes, reviews } from "../db/pg/schema.js";
import { actorOf, loadActors } from "../lib/actors.js";
import { toAction, toItem, toLog, toPlanNode, toReview } from "../lib/dto.js";

/** 全量导出，用于备份或迁移。RLS 天然限定在当前项目。 */
export async function exportAll(db: PgDb): Promise<ExportPayload> {
  const itemRows = await db.select().from(items).orderBy(asc(items.id));
  const logRows = await db.select().from(logs).orderBy(asc(logs.id));
  const reviewRows = await db.select().from(reviews).orderBy(asc(reviews.id));
  const actionRows = await db.select().from(actions).orderBy(asc(actions.id));
  const planRows = await db.select().from(planNodes).orderBy(asc(planNodes.itemId), asc(planNodes.position), asc(planNodes.id));
  const actors = await loadActors(db, [
    ...logRows.flatMap((row) => [row.createdBy, row.updatedBy]),
    ...reviewRows.map((row) => row.createdBy),
    ...actionRows.flatMap((row) => [row.createdBy, row.updatedBy]),
    ...planRows.flatMap((row) => [row.createdBy, row.updatedBy]),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    items: itemRows.map(toItem),
    logs: logRows.map((row) =>
      toLog(row, actorOf(actors, row.createdBy), actorOf(actors, row.updatedBy)),
    ),
    reviews: reviewRows.map((row) => toReview(row, actorOf(actors, row.createdBy))),
    actions: actionRows.map((row) =>
      toAction(row, actorOf(actors, row.createdBy), actorOf(actors, row.updatedBy)),
    ),
    planNodes: planRows.map((row) =>
      toPlanNode(row, actorOf(actors, row.createdBy), actorOf(actors, row.updatedBy)),
    ),
  };
}
