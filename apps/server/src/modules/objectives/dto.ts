import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Actor, CheckIn, Objective, ObjectiveMetric, WorkCounts } from "@pdca/shared";
import type { PgDb } from "../../infra/db.js";
import { actorOf, loadActors } from "../../infra/actors.js";
import { workItems } from "../work/schema.js";
import { checkIns, type objectives } from "./schema.js";

export type ObjectiveRow = typeof objectives.$inferSelect;
export type CheckInRow = typeof checkIns.$inferSelect;

export function metricOf(row: ObjectiveRow): ObjectiveMetric | null {
  if (
    !row.metricName ||
    !row.metricDirection ||
    row.metricBaseline === null ||
    row.metricTarget === null ||
    row.metricCurrent === null
  ) {
    return null;
  }
  return {
    name: row.metricName,
    unit: row.metricUnit,
    direction: row.metricDirection,
    baseline: row.metricBaseline,
    target: row.metricTarget,
    current: row.metricCurrent,
  };
}

export function toObjective(row: ObjectiveRow): Objective {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    successCriteria: row.successCriteria,
    ownerId: row.ownerId,
    reviewerId: row.reviewerId,
    dueAt: row.dueAt?.getTime() ?? null,
    nextCheckAt: row.nextCheckAt?.getTime() ?? null,
    checkinCadenceDays: row.checkinCadenceDays,
    status: row.status,
    closedAt: row.closedAt?.getTime() ?? null,
    metric: metricOf(row),
    createdBy: row.createdBy,
    createdAt: row.createdAt.getTime(),
    updatedAt: row.updatedAt.getTime(),
  };
}

export function toCheckIn(row: CheckInRow, createdBy: Actor | null): CheckIn {
  return {
    id: row.id,
    objectiveId: row.objectiveId,
    status: row.status,
    result: row.result,
    blockers: row.blockers,
    nextStep: row.nextStep,
    decision: row.decision,
    metricValue: row.metricValue,
    workDone: row.workDone,
    workTotal: row.workTotal,
    retrospective: row.retrospective,
    createdBy,
    createdAt: row.createdAt.getTime(),
  };
}

export async function workCountsFor(
  db: PgDb,
  projectId: string,
  objectiveId: number,
): Promise<WorkCounts> {
  const [row] = await db
    .select({
      done: sql<number>`count(*) filter (where ${workItems.status} = 'done')::int`,
      total: sql<number>`count(*) filter (where ${workItems.status} <> 'cancelled')::int`,
    })
    .from(workItems)
    .where(and(eq(workItems.projectId, projectId), eq(workItems.objectiveId, objectiveId)));
  return { done: Number(row?.done ?? 0), total: Number(row?.total ?? 0) };
}

export async function workCountsByObjective(
  db: PgDb,
  projectId: string,
  objectiveIds: number[],
): Promise<Map<number, WorkCounts>> {
  const result = new Map<number, WorkCounts>();
  if (objectiveIds.length === 0) return result;
  const rows = await db
    .select({
      objectiveId: workItems.objectiveId,
      done: sql<number>`count(*) filter (where ${workItems.status} = 'done')::int`,
      total: sql<number>`count(*) filter (where ${workItems.status} <> 'cancelled')::int`,
    })
    .from(workItems)
    .where(and(eq(workItems.projectId, projectId), inArray(workItems.objectiveId, objectiveIds)))
    .groupBy(workItems.objectiveId);
  for (const row of rows) {
    if (row.objectiveId !== null) {
      result.set(row.objectiveId, { done: Number(row.done), total: Number(row.total) });
    }
  }
  return result;
}

/** Latest check-in per objective, with actors resolved in one batch. */
export async function latestChecksFor(
  db: PgDb,
  projectId: string,
  objectiveIds: number[],
): Promise<Map<number, CheckIn>> {
  const result = new Map<number, CheckIn>();
  if (objectiveIds.length === 0) return result;

  const rows = await db
    .select()
    .from(checkIns)
    .where(and(eq(checkIns.projectId, projectId), inArray(checkIns.objectiveId, objectiveIds)))
    .orderBy(desc(checkIns.createdAt), desc(checkIns.id));
  const latestRows: CheckInRow[] = [];
  const seen = new Set<number>();
  for (const row of rows) {
    if (!seen.has(row.objectiveId)) {
      seen.add(row.objectiveId);
      latestRows.push(row);
    }
  }
  const actors = await loadActors(
    db,
    latestRows.map((row) => row.createdBy),
  );
  for (const row of latestRows) {
    result.set(row.objectiveId, toCheckIn(row, actorOf(actors, row.createdBy)));
  }
  return result;
}

export async function listCheckInsFor(
  db: PgDb,
  projectId: string,
  objectiveId: number,
): Promise<CheckIn[]> {
  const rows = await db
    .select()
    .from(checkIns)
    .where(and(eq(checkIns.projectId, projectId), eq(checkIns.objectiveId, objectiveId)))
    .orderBy(desc(checkIns.createdAt), desc(checkIns.id))
    .limit(200);
  const actors = await loadActors(
    db,
    rows.map((row) => row.createdBy),
  );
  return rows.map((row) => toCheckIn(row, actorOf(actors, row.createdBy)));
}
