import { and, eq } from "drizzle-orm";
import type { CreateWorklogInput, Worklog } from "@pdca/shared";
import type { PgDb, ProjectContext } from "../../infra/db.js";
import { actorOf, loadActors } from "../../infra/actors.js";
import { badRequest, notFound } from "../../infra/errors.js";
import { writeActivity } from "../timeline/write.js";
import { workItems, worklogs } from "./schema.js";

/** Time is separate from narrative comments. A worklog belongs to a concrete WorkItem. */
export async function addWorklog(
  db: PgDb,
  ctx: ProjectContext,
  workItemId: number,
  input: CreateWorklogInput,
): Promise<Worklog> {
  const minutes = Math.trunc(input.minutes);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
    throw badRequest("工时必须是 1 到 1440 之间的整数分钟");
  }
  const now = new Date();
  const occurredAt = input.occurredAt !== undefined ? new Date(input.occurredAt) : now;
  if (occurredAt.getTime() > now.getTime() + 60_000) {
    throw badRequest("工时时间不能晚于当前时间");
  }

  const item = (
    await db
      .select()
      .from(workItems)
      .where(and(eq(workItems.projectId, ctx.projectId), eq(workItems.id, workItemId)))
      .limit(1)
  )[0];
  if (!item) throw notFound("任务不存在");

  const row = (
    await db
      .insert(worklogs)
      .values({
        projectId: ctx.projectId,
        workItemId,
        minutes,
        note: input.note?.trim() || null,
        occurredAt,
        createdBy: ctx.userId,
        createdAt: now,
      })
      .returning()
  )[0];
  if (!row) throw notFound("工时创建失败");

  await writeActivity(db, {
    projectId: ctx.projectId,
    objectiveId: item.objectiveId,
    workItemId,
    actorId: ctx.userId,
    kind: "worklog.created",
    data: { minutes, itemTitle: item.title, detail: row.note },
    now,
  });

  const actors = await loadActors(db, [row.createdBy]);
  return {
    id: row.id,
    workItemId: row.workItemId,
    minutes: row.minutes,
    note: row.note,
    occurredAt: row.occurredAt.getTime(),
    author: actorOf(actors, row.createdBy),
    createdAt: row.createdAt.getTime(),
  };
}
