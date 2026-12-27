import type { ActivityKind } from "@pdca/shared";
import type { PgDb } from "../../infra/db.js";
import { activities } from "./schema.js";

export interface ActivityInput {
  projectId: string;
  objectiveId?: number | null;
  workItemId?: number | null;
  actorId: string | null;
  kind: ActivityKind;
  data?: Record<string, unknown>;
  now?: Date;
}

/** System events are written in the same transaction as the mutation that caused them. */
export async function writeActivity(db: PgDb, input: ActivityInput): Promise<void> {
  const now = input.now ?? new Date();
  await db.insert(activities).values({
    projectId: input.projectId,
    objectiveId: input.objectiveId ?? null,
    workItemId: input.workItemId ?? null,
    actorId: input.actorId,
    kind: input.kind,
    data: input.data ?? {},
    createdAt: now,
  });
}
