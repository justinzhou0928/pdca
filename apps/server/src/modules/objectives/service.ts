import { and, desc, eq, ilike, inArray, notInArray, or, sql } from "drizzle-orm";
import {
  DAY_MS,
  objectiveProgress,
  validateMetricDefinition,
  type Actor,
  type ObjectiveDetail,
  type ObjectiveMetricInput,
  type ObjectiveStatus,
  type ObjectiveSummary,
  type CreateObjectiveInput,
  type UpdateObjectiveInput,
} from "@pdca/shared";
import type { PgDb, ProjectContext } from "../../infra/db.js";
import { actorOf, loadActors } from "../../infra/actors.js";
import { badRequest, invalidTransition, notFound } from "../../infra/errors.js";
import { objectives } from "./schema.js";
import {
  latestChecksFor,
  latestFollowUpsFor,
  metricOf,
  toObjective,
  workCountsByObjective,
  workCountsFor,
  type ObjectiveRow,
} from "./dto.js";
import { writeActivity } from "../timeline/write.js";
import { recurringTaskSeries } from "../calendar/schema.js";

export interface ListObjectivesQuery {
  q?: string;
  status?: "active" | "closed" | ObjectiveStatus;
}

export interface ListObjectivesOptions {
  /** null disables the API cap for internal consumers that must see every objective. */
  limit?: number | null;
}

interface MetricColumns {
  metricName: string | null;
  metricUnit: string | null;
  metricDirection: "lower_is_better" | "higher_is_better" | null;
  metricBaseline: number | null;
  metricTarget: number | null;
  metricCurrent: number | null;
}

const EMPTY_METRIC: MetricColumns = {
  metricName: null,
  metricUnit: null,
  metricDirection: null,
  metricBaseline: null,
  metricTarget: null,
  metricCurrent: null,
};

function metricColumns(metric: ObjectiveMetricInput | null): MetricColumns {
  if (metric === null) return EMPTY_METRIC;
  const unit = metric.unit?.trim() || null;
  const validationError = validateMetricDefinition({
    name: metric.name.trim(),
    unit,
    direction: metric.direction,
    baseline: metric.baseline,
    target: metric.target,
    current: metric.current,
  });
  if (validationError) throw badRequest(validationError);
  return {
    metricName: metric.name.trim(),
    metricUnit: unit,
    metricDirection: metric.direction,
    metricBaseline: metric.baseline,
    metricTarget: metric.target,
    metricCurrent: metric.current,
  };
}

function toSummary(
  row: ObjectiveRow,
  actors: Map<string, Actor>,
  latestCheck: ObjectiveSummary["latestCheck"],
  latestFollowUp: ObjectiveSummary["latestFollowUp"],
  workCounts: ObjectiveSummary["workCounts"],
  activeSeriesCount: number,
): ObjectiveSummary {
  const metric = metricOf(row);
  return {
    ...toObjective(row),
    owner: actorOf(actors, row.ownerId),
    reviewer: actorOf(actors, row.reviewerId),
    latestCheck,
    latestFollowUp,
    workCounts,
    activeSeriesCount,
    progress: objectiveProgress(metric, workCounts),
  };
}

async function activeSeriesCountsByObjective(
  db: PgDb,
  projectId: string,
  objectiveIds: number[],
): Promise<Map<number, number>> {
  const result = new Map<number, number>();
  if (objectiveIds.length === 0) return result;
  const rows = await db
    .select({
      objectiveId: recurringTaskSeries.objectiveId,
      count: sql<number>`count(*)::int`,
    })
    .from(recurringTaskSeries)
    .where(
      and(
        eq(recurringTaskSeries.projectId, projectId),
        eq(recurringTaskSeries.active, true),
        inArray(recurringTaskSeries.objectiveId, objectiveIds),
      ),
    )
    .groupBy(recurringTaskSeries.objectiveId);
  for (const row of rows) {
    if (row.objectiveId !== null) result.set(row.objectiveId, Number(row.count));
  }
  return result;
}

async function activeSeriesCountFor(
  db: PgDb,
  projectId: string,
  objectiveId: number,
): Promise<number> {
  const counts = await activeSeriesCountsByObjective(db, projectId, [objectiveId]);
  return counts.get(objectiveId) ?? 0;
}

function actorIdsOf(rows: ObjectiveRow[]): Array<string | null> {
  return rows.flatMap((row) => [row.ownerId, row.reviewerId, row.closedBy]);
}

function filterCondition(projectId: string, query: ListObjectivesQuery) {
  const conditions = [eq(objectives.projectId, projectId)];
  if (query.status === "active") {
    conditions.push(notInArray(objectives.status, ["achieved", "cancelled"]));
  } else if (query.status === "closed") {
    conditions.push(inArray(objectives.status, ["achieved", "cancelled"]));
  } else if (query.status) {
    conditions.push(eq(objectives.status, query.status));
  }
  if (query.q) {
    const escaped = query.q.replace(/[\\%_]/g, "\\$&");
    const keyword = `%${escaped}%`;
    const search = or(ilike(objectives.title, keyword), ilike(objectives.description, keyword));
    if (search) conditions.push(search);
  }
  return and(...conditions);
}

export async function listObjectives(
  db: PgDb,
  projectId: string,
  query: ListObjectivesQuery = {},
  options: ListObjectivesOptions = {},
): Promise<ObjectiveSummary[]> {
  const base = db
    .select()
    .from(objectives)
    .where(filterCondition(projectId, query))
    .orderBy(
      sql`case ${objectives.priority} when 'p1' then 1 when 'p2' then 2 else 3 end`,
      desc(objectives.updatedAt),
      desc(objectives.id),
    );
  const limit = options.limit === undefined ? 500 : options.limit;
  const rows = limit === null ? await base : await base.limit(limit);
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);
  // One request owns one database client/transaction. Run reads sequentially on that client;
  // do not parallelize statements over the same pg connection.
  const actors = await loadActors(db, actorIdsOf(rows));
  const checks = await latestChecksFor(db, projectId, ids);
  const followUps = await latestFollowUpsFor(
    db,
    projectId,
    ids.flatMap((id) => {
      const check = checks.get(id);
      return check ? [check] : [];
    }),
  );
  const counts = await workCountsByObjective(db, projectId, ids);
  const seriesCounts = await activeSeriesCountsByObjective(db, projectId, ids);
  return rows.map((row) =>
    toSummary(
      row,
      actors,
      checks.get(row.id) ?? null,
      followUps.get(checks.get(row.id)?.id ?? -1) ?? null,
      counts.get(row.id) ?? { done: 0, total: 0 },
      seriesCounts.get(row.id) ?? 0,
    ),
  );
}

export async function getObjective(
  db: PgDb,
  projectId: string,
  objectiveId: number,
): Promise<ObjectiveDetail> {
  const row = (
    await db
      .select()
      .from(objectives)
      .where(and(eq(objectives.projectId, projectId), eq(objectives.id, objectiveId)))
      .limit(1)
  )[0];
  if (!row) throw notFound("目标不存在");

  const actors = await loadActors(db, actorIdsOf([row]));
  const checks = await latestChecksFor(db, projectId, [row.id]);
  const followUps = await latestFollowUpsFor(
    db,
    projectId,
    [checks.get(row.id)].filter((check): check is NonNullable<typeof check> => Boolean(check)),
  );
  const counts = await workCountsFor(db, projectId, row.id);
  const summary = toSummary(
    row,
    actors,
    checks.get(row.id) ?? null,
    followUps.get(checks.get(row.id)?.id ?? -1) ?? null,
    counts,
    await activeSeriesCountFor(db, projectId, row.id),
  );
  return {
    ...summary,
    closedBy: actorOf(actors, row.closedBy),
    retrospective: row.retrospective,
  };
}

export async function createObjective(
  db: PgDb,
  ctx: ProjectContext,
  input: CreateObjectiveInput,
): Promise<ObjectiveDetail> {
  const title = input.title.trim();
  const successCriteria = input.successCriteria.trim();
  if (!title) throw badRequest("目标标题不能为空");
  if (!successCriteria) throw badRequest("成功标准不能为空");

  const metric = input.metric ? metricColumns(input.metric) : EMPTY_METRIC;
  const now = new Date();
  const inserted = (
    await db
      .insert(objectives)
      .values({
        projectId: ctx.projectId,
        title,
        description: input.description?.trim() || null,
        successCriteria,
        priority: input.priority ?? "p2",
        ownerId: input.ownerId ?? ctx.userId,
        reviewerId: input.reviewerId ?? null,
        dueAt: input.dueAt != null ? new Date(input.dueAt) : null,
        nextCheckAt: input.nextCheckAt != null ? new Date(input.nextCheckAt) : null,
        checkinCadenceDays: input.checkinCadenceDays ?? 7,
        status: "on_track",
        createdBy: ctx.userId,
        createdAt: now,
        updatedAt: now,
        ...metric,
      })
      .returning()
  )[0];
  if (!inserted) throw notFound("目标创建失败");

  await writeActivity(db, {
    projectId: ctx.projectId,
    objectiveId: inserted.id,
    actorId: ctx.userId,
    kind: "objective.created",
    data: { title },
    now,
  });
  return getObjective(db, ctx.projectId, inserted.id);
}

export async function updateObjective(
  db: PgDb,
  ctx: ProjectContext,
  objectiveId: number,
  input: UpdateObjectiveInput,
): Promise<ObjectiveDetail> {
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
    throw invalidTransition("目标已关闭，请先重开后再修改");
  }

  const now = new Date();
  const patch: Partial<typeof objectives.$inferInsert> = { updatedAt: now };
  if (input.title !== undefined) {
    const title = input.title.trim();
    if (!title) throw badRequest("目标标题不能为空");
    patch.title = title;
  }
  if (input.description !== undefined) patch.description = input.description?.trim() || null;
  if (input.successCriteria !== undefined) {
    const successCriteria = input.successCriteria.trim();
    if (!successCriteria) throw badRequest("成功标准不能为空");
    patch.successCriteria = successCriteria;
  }
  if (input.priority !== undefined) patch.priority = input.priority;
  if (input.ownerId !== undefined) patch.ownerId = input.ownerId;
  if (input.reviewerId !== undefined) patch.reviewerId = input.reviewerId;
  if (input.dueAt !== undefined) patch.dueAt = input.dueAt === null ? null : new Date(input.dueAt);
  if (input.nextCheckAt !== undefined) {
    patch.nextCheckAt = input.nextCheckAt === null ? null : new Date(input.nextCheckAt);
  }
  if (input.checkinCadenceDays !== undefined) patch.checkinCadenceDays = input.checkinCadenceDays;
  if (input.metric !== undefined) Object.assign(patch, metricColumns(input.metric));

  const updated = (
    await db
      .update(objectives)
      .set(patch)
      .where(and(eq(objectives.projectId, ctx.projectId), eq(objectives.id, objectiveId)))
      .returning()
  )[0];
  if (!updated) throw notFound("目标不存在");

  await writeActivity(db, {
    projectId: ctx.projectId,
    objectiveId,
    actorId: ctx.userId,
    kind: "objective.updated",
    data: { title: updated.title, fields: Object.keys(input) },
    now,
  });
  return getObjective(db, ctx.projectId, objectiveId);
}

/** Reopen a closed objective. History stays in check-ins; the previous retrospective is retained there. */
export async function reopenObjective(
  db: PgDb,
  ctx: ProjectContext,
  objectiveId: number,
): Promise<ObjectiveDetail> {
  const current = (
    await db
      .select()
      .from(objectives)
      .where(and(eq(objectives.projectId, ctx.projectId), eq(objectives.id, objectiveId)))
      .limit(1)
      .for("update")
  )[0];
  if (!current) throw notFound("目标不存在");
  if (current.status !== "achieved" && current.status !== "cancelled") {
    throw invalidTransition("只有已关闭的目标可以重开");
  }
  const now = new Date();
  const nextCheck = new Date(now.getTime() + current.checkinCadenceDays * DAY_MS);
  await db
    .update(objectives)
    .set({
      status: "on_track",
      closedAt: null,
      closedBy: null,
      retrospective: null,
      nextCheckAt: nextCheck,
      updatedAt: now,
    })
    .where(and(eq(objectives.projectId, ctx.projectId), eq(objectives.id, objectiveId)));
  await writeActivity(db, {
    projectId: ctx.projectId,
    objectiveId,
    actorId: ctx.userId,
    kind: "objective.reopened",
    data: { title: current.title },
    now,
  });
  return getObjective(db, ctx.projectId, objectiveId);
}
