import { and, eq } from "drizzle-orm";
import {
  DAY_MS,
  type CheckIn,
  type CheckInResult,
  type CreateCheckInInput,
} from "@pdca/shared";
import type { PgDb, ProjectContext } from "../../infra/db.js";
import { actorOf, loadActors } from "../../infra/actors.js";
import { badRequest, invalidTransition, notFound } from "../../infra/errors.js";
import { writeActivity } from "../timeline/write.js";
import { createWorkItemForObjective } from "../work/service.js";
import { checkIns, objectives } from "./schema.js";
import { listCheckInsFor, toCheckIn, workCountsFor } from "./dto.js";
import { getObjective } from "./service.js";

export async function listCheckIns(
  db: PgDb,
  projectId: string,
  objectiveId: number,
): Promise<CheckIn[]> {
  const exists = (
    await db
      .select({ id: objectives.id })
      .from(objectives)
      .where(and(eq(objectives.projectId, projectId), eq(objectives.id, objectiveId)))
      .limit(1)
  )[0];
  if (!exists) throw notFound("目标不存在");
  return listCheckInsFor(db, projectId, objectiveId);
}

function followUpTitle(nextStep: string): string {
  return nextStep.replace(/\s+/g, " ").trim().slice(0, 200);
}

/**
 * Check + Act in one use case:
 * snapshot work progress → insert CheckIn → update health/lifecycle → activity → optional follow-up WorkItem.
 */
export async function submitCheckIn(
  db: PgDb,
  ctx: ProjectContext,
  objectiveId: number,
  input: CreateCheckInInput,
): Promise<CheckInResult> {
  const current = (
    await db
      .select()
      .from(objectives)
      .where(and(eq(objectives.projectId, ctx.projectId), eq(objectives.id, objectiveId)))
      .limit(1)
      .for("update")
  )[0];
  if (!current) throw notFound("目标不存在");
  if (current.status === "achieved" || current.status === "cancelled") {
    throw invalidTransition("目标已关闭，请先重开后再提交检查");
  }

  const result = input.result.trim();
  if (!result) throw badRequest("实际结果不能为空");
  const nextStep = input.nextStep?.trim() || null;
  const retrospective = input.retrospective?.trim() || null;
  if (input.decision === "complete" && !retrospective) {
    throw badRequest("选择完成并复盘时必须填写复盘");
  }
  if (input.createFollowUp && !nextStep) {
    throw badRequest("创建后续任务前需要填写下一步");
  }

  let metricValue: number | null = input.metricValue ?? null;
  if (current.metricName) {
    metricValue = input.metricValue ?? current.metricCurrent;
    if (metricValue === null || !Number.isFinite(metricValue)) {
      throw badRequest("当前目标有关键指标，请填写本次指标值");
    }
  }

  const now = new Date();
  const workCounts = await workCountsFor(db, ctx.projectId, objectiveId);

  const inserted = (
    await db
      .insert(checkIns)
      .values({
        projectId: ctx.projectId,
        objectiveId,
        status: input.status,
        result,
        blockers: input.blockers?.trim() || null,
        nextStep,
        decision: input.decision,
        metricValue,
        workDone: workCounts.done,
        workTotal: workCounts.total,
        retrospective,
        createdBy: ctx.userId,
        createdAt: now,
      })
      .returning()
  )[0];
  if (!inserted) throw notFound("检查创建失败");

  const closing = input.decision === "complete" || input.decision === "stop";
  const nextStatus = input.decision === "complete" ? "achieved" : input.decision === "stop" ? "cancelled" : input.status;
  const nextCheckAt = closing
    ? null
    : new Date(now.getTime() + current.checkinCadenceDays * DAY_MS);

  const patch: Partial<typeof objectives.$inferInsert> = {
    status: nextStatus,
    updatedAt: now,
    nextCheckAt,
  };
  if (current.metricName) patch.metricCurrent = metricValue;
  if (closing) {
    patch.closedAt = now;
    patch.closedBy = ctx.userId;
    patch.retrospective = retrospective;
  }

  await db
    .update(objectives)
    .set(patch)
    .where(and(eq(objectives.projectId, ctx.projectId), eq(objectives.id, objectiveId)));

  await writeActivity(db, {
    projectId: ctx.projectId,
    objectiveId,
    actorId: ctx.userId,
    kind: "check_in.created",
    data: { status: input.status, decision: input.decision, detail: result },
    now,
  });
  if (closing) {
    await writeActivity(db, {
      projectId: ctx.projectId,
      objectiveId,
      actorId: ctx.userId,
      kind: "objective.closed",
      data: { title: current.title, outcome: nextStatus },
      now,
    });
  }

  let followUp = null;
  if (input.createFollowUp && nextStep) {
    followUp = await createWorkItemForObjective(
      db,
      ctx,
      objectiveId,
      {
        title: followUpTitle(nextStep),
        parentId: null,
        ownerId: input.followUpOwnerId ?? ctx.userId,
        dueAt: input.followUpDueAt ?? null,
        status: "todo",
      },
      { now, originCheckInId: inserted.id, allowClosed: true },
    );
  }

  const actors = await loadActors(db, [inserted.createdBy]);
  const objective = await getObjective(db, ctx.projectId, objectiveId);
  return {
    checkIn: toCheckIn(inserted, actorOf(actors, inserted.createdBy)),
    objective,
    followUp,
  };
}
