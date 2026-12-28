import type { PgDb } from "../../infra/db.js";
import { adminAudit } from "./schema.js";

export async function insertAudit(
  db: PgDb,
  actorId: string,
  action: string,
  targetType: string,
  targetId: string,
  detail: unknown,
): Promise<void> {
  await db.insert(adminAudit).values({
    actorId,
    action,
    targetType,
    targetId,
    detail,
  });
}
