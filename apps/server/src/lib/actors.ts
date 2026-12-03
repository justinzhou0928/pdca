import { inArray } from "drizzle-orm";
import type { Actor } from "@pdca/shared";
import type { PgDb } from "../db/pg/client.js";
import { user } from "../db/pg/auth-schema.js";

/** 批量解析业务记录的操作者，避免每条记录单独查一次用户表。 */
export async function loadActors(
  db: PgDb,
  ids: Array<string | null | undefined>,
): Promise<Map<string, Actor>> {
  const unique = [...new Set(ids.filter((id): id is string => !!id))];
  if (unique.length === 0) return new Map();

  const rows = await db
    .select({ id: user.id, name: user.name, email: user.email })
    .from(user)
    .where(inArray(user.id, unique));

  return new Map(rows.map((row) => [row.id, row]));
}

export function actorOf(actors: Map<string, Actor>, id: string | null | undefined): Actor | null {
  return id ? actors.get(id) ?? null : null;
}