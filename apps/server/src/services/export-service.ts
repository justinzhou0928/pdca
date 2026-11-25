import { asc } from "drizzle-orm";
import type { ExportPayload } from "@pdca/shared";
import type { PgDb } from "../db/pg/client.js";
import { actions, items, logs, reviews } from "../db/pg/schema.js";
import { toAction, toItem, toLog, toReview } from "../lib/dto.js";

/** 全量导出，用于备份或迁移。RLS 天然限定在当前租户。 */
export async function exportAll(db: PgDb): Promise<ExportPayload> {
  return {
    exportedAt: new Date().toISOString(),
    items: (await db.select().from(items).orderBy(asc(items.id))).map(toItem),
    logs: (await db.select().from(logs).orderBy(asc(logs.id))).map(toLog),
    reviews: (await db.select().from(reviews).orderBy(asc(reviews.id))).map(toReview),
    actions: (await db.select().from(actions).orderBy(asc(actions.id))).map(toAction),
  };
}

