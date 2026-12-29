import { and, eq } from "drizzle-orm";
import type { CreateWorklogInput, Worklog } from "@pdca/shared";
import type { PgDb, ProjectContext } from "../../infra/db.js";
import { actorOf, loadActors } from "../../infra/actors.js";
import { badRequest, invalidTransition, notFound } from "../../infra/errors.js";
import { objectives } from "../objectives/schema.js";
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

  const initial = (
    await db
      .select()
      .from(workItems)
      .where(and(eq(workItems.projectId, ctx.projectId), eq(workItems.id, workItemId)))
      .limit(1)
  )[0];
  if (!initial) throw notFound("任务不存在");
  if (initial.objectiveId !== null) {
    const objective = (
      await db
        .select({ status: objectives.status })
        .from(objectives)
        .where(and(eq(objectives.projectId, ctx.projectId), eq(objectives.id, initial.objectiveId)))
        .limit(1)
        .for("update")
    )[0];
    if (!objective) throw notFound("目标不存在");
    if (objective.status === "achieved" || objective.status === "cancelled") {
      throw invalidTransition("目标已关闭，不能登记工时");
    }
  }
  // Lock order matches task updates: objective first, then the task row. Re-reading under the
  // lock closes the race where the task is cancelled between the initial read and the insert.
  const item = (
    await db
      .select()
      .from(workItems)
      .where(and(eq(workItems.projectId, ctx.projectId), eq(workItems.id, workItemId)))
      .limit(1)
      .for("update")
  )[0];
  if (!item) throw notFound("任务不存在");
  if (item.objectiveId !== initial.objectiveId) {
    throw invalidTransition("任务归属已变化，请刷新后重试");
  }
  if (item.status === "cancelled") throw invalidTransition("已取消任务不能登记工时");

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
