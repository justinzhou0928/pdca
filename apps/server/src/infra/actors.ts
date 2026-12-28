import { inArray } from "drizzle-orm";
import type { Actor } from "@pdca/shared";
import type { PgDb } from "./db.js";
import { user } from "../modules/identity/schema.js";

/** Bulk-resolve actor ids to display actors from auth.user. */
export async function loadActors(
  db: PgDb,
  ids: Array<string | null | undefined>,
): Promise<Map<string, Actor>> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (unique.length === 0) return new Map();
  const rows = await db
    .select({ id: user.id, name: user.name, email: user.email })
    .from(user)
    .where(inArray(user.id, unique));
  return new Map(rows.map((row) => [row.id, row]));
}

export function actorOf(actors: Map<string, Actor>, id: string | null | undefined): Actor | null {
  return id ? (actors.get(id) ?? null) : null;
}
