import { and, eq, inArray } from "drizzle-orm";
import {
  DAY_MS,
  type CheckIn,
  type CheckInResult,
  type CreateCheckInInput,
} from "@pdca/shared";
import type { PgDb, ProjectContext } from "../../infra/db.js";
import { actorOf, loadActors } from "../../infra/actors.js";
import { badRequest, invalidTransition, notFound } from "../../infra/errors.js";
import { reminders, recurringTaskSeries } from "../calendar/schema.js";
import { writeActivity } from "../timeline/write.js";
import { createStandaloneWorkItem, createWorkItemForObjective } from "../work/service.js";
import { workItems } from "../work/schema.js";
import { toWorkItem } from "../work/dto.js";
import { checkIns, objectives } from "./schema.js";
import { listCheckInsFor, toCheckIn, workCountsFor, type CheckInRow } from "./dto.js";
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

async function resultFor(
  db: PgDb,
  projectId: string,
  objectiveId: number,
  row: CheckInRow,
): Promise<CheckInResult> {
  const actors = await loadActors(db, [row.createdBy]);
  const followUpRow = (
    await db
      .select()
      .from(workItems)
      .where(and(eq(workItems.projectId, projectId), eq(workItems.originCheckInId, row.id)))
      .limit(1)
  )[0];
  const objective = await getObjective(db, projectId, objectiveId);
  let followUp = null;
  if (followUpRow) {
    const followUpActors = await loadActors(db, [followUpRow.ownerId]);
    followUp = toWorkItem(followUpRow, actorOf(followUpActors, followUpRow.ownerId));
  }
  return {
    checkIn: toCheckIn(row, actorOf(actors, row.createdBy)),
    objective,
    followUp,
  };
}

async function cancelOpenWorkForClosedObjective(
  db: PgDb,
  ctx: ProjectContext,
  objectiveId: number,
  now: Date,
): Promise<void> {
  const rows = await db
    .select({ id: workItems.id, title: workItems.title, status: workItems.status })
    .from(workItems)
    .where(and(eq(workItems.projectId, ctx.projectId), eq(workItems.objectiveId, objectiveId)))
    .for("update");
  const open = rows.filter((row) => row.status === "todo" || row.status === "doing");
  if (open.length > 0) {
    const openIds = open.map((row) => row.id);
    await db
      .update(workItems)
      .set({
        status: "cancelled",
        completedAt: null,
        updatedAt: now,
        updatedBy: ctx.userId,
      })
      .where(
        and(
          eq(workItems.projectId, ctx.projectId),
          eq(workItems.objectiveId, objectiveId),
          inArray(workItems.id, openIds),
        ),
      );
    for (const task of open) {
      await writeActivity(db, {
        projectId: ctx.projectId,
        objectiveId,
        workItemId: task.id,
        actorId: ctx.userId,
        kind: "work_item.status_changed",
        data: {
          title: task.title,
          from: task.status,
          to: "cancelled",
          reason: "objective_closed",
        },
        now,
      });
    }
  }
  const allIds = rows.map((row) => row.id);
  if (allIds.length > 0) {
    await db
      .delete(reminders)
      .where(
        and(
          eq(reminders.projectId, ctx.projectId),
          inArray(reminders.workItemId, allIds),
        ),
      );
  }
  await db
    .update(recurringTaskSeries)
    .set({ active: false, updatedAt: now })
    .where(
      and(
        eq(recurringTaskSeries.projectId, ctx.projectId),
        eq(recurringTaskSeries.objectiveId, objectiveId),
        eq(recurringTaskSeries.active, true),
      ),
    );
}

/**
 * Check + Act in one idempotent use case:
 * snapshot work progress → insert CheckIn → update lifecycle → activity → optional follow-up.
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

  const prior = (
    await db
      .select()
      .from(checkIns)
      .where(
        and(
          eq(checkIns.projectId, ctx.projectId),
          eq(checkIns.objectiveId, objectiveId),
          eq(checkIns.clientRequestId, input.clientRequestId),
        ),
      )
      .limit(1)
  )[0];
  if (prior) return resultFor(db, ctx.projectId, objectiveId, prior);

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
        clientRequestId: input.clientRequestId,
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
  const nextStatus =
    input.decision === "complete"
      ? "achieved"
      : input.decision === "stop"
        ? "cancelled"
        : input.status;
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
    await cancelOpenWorkForClosedObjective(db, ctx, objectiveId, now);
  }

  if (input.createFollowUp && nextStep) {
    const followUpInput = {
      title: followUpTitle(nextStep),
      parentId: null,
      ownerId: input.followUpOwnerId ?? ctx.userId,
      dueAt: input.followUpDueAt ?? null,
      status: "todo" as const,
    };
    if (closing) {
      // A follow-up of a closed objective is intentionally independent, not dead work under
      // an objective where every task is read-only.
      await createStandaloneWorkItem(db, ctx, followUpInput, {
        now,
        originCheckInId: inserted.id,
      });
    } else {
      await createWorkItemForObjective(db, ctx, objectiveId, followUpInput, {
        now,
        originCheckInId: inserted.id,
      });
    }
  }

  return resultFor(db, ctx.projectId, objectiveId, inserted);
}
