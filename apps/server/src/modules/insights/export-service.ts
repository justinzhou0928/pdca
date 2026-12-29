import { asc, eq } from "drizzle-orm";
import type {
  Activity,
  ActivityKind,
  Comment,
  ExportPayload,
  ProjectDetail,
  Worklog,
} from "@pdca/shared";
import type { PgDb } from "../../infra/db.js";
import { actorOf, loadActors } from "../../infra/actors.js";
import { toCheckIn, toObjective } from "../objectives/dto.js";
import { checkIns, objectives } from "../objectives/schema.js";
import { workItems, worklogs } from "../work/schema.js";
import { toWorkItem } from "../work/dto.js";
import { activities, comments } from "../timeline/schema.js";
import { activitySummary } from "../timeline/activity.js";
import { recurringTaskSeries, reminders } from "../calendar/schema.js";

/** Full project export for backup/portability. RLS scopes every query to the active project. */
export async function exportAll(db: PgDb, detail: ProjectDetail): Promise<ExportPayload> {
  const project = detail.project;
  const objectiveRows = await db
    .select()
    .from(objectives)
    .where(eq(objectives.projectId, project.id))
    .orderBy(asc(objectives.id));
  const workRows = await db
    .select()
    .from(workItems)
    .where(eq(workItems.projectId, project.id))
    .orderBy(asc(workItems.id));
  const checkRows = await db
    .select()
    .from(checkIns)
    .where(eq(checkIns.projectId, project.id))
    .orderBy(asc(checkIns.id));
  const commentRows = await db
    .select()
    .from(comments)
    .where(eq(comments.projectId, project.id))
    .orderBy(asc(comments.id));
  const worklogRows = await db
    .select()
    .from(worklogs)
    .where(eq(worklogs.projectId, project.id))
    .orderBy(asc(worklogs.id));
  const activityRows = await db
    .select()
    .from(activities)
    .where(eq(activities.projectId, project.id))
    .orderBy(asc(activities.id));
  const seriesRows = await db
    .select()
    .from(recurringTaskSeries)
    .where(eq(recurringTaskSeries.projectId, project.id))
    .orderBy(asc(recurringTaskSeries.createdAt), asc(recurringTaskSeries.id));
  const reminderRows = await db
    .select()
    .from(reminders)
    .where(eq(reminders.projectId, project.id))
    .orderBy(asc(reminders.id));

  const actors = await loadActors(db, [
    ...workRows.map((row) => row.ownerId),
    ...checkRows.map((row) => row.createdBy),
    ...commentRows.map((row) => row.authorId),
    ...worklogRows.map((row) => row.createdBy),
    ...activityRows.map((row) => row.actorId),
  ]);

  const mappedComments: Comment[] = commentRows.map((row) => ({
    id: row.id,
    objectiveId: row.objectiveId,
    body: row.body,
    author: actorOf(actors, row.authorId),
    createdAt: row.createdAt.getTime(),
    updatedAt: row.updatedAt.getTime(),
  }));
  const mappedWorklogs: Worklog[] = worklogRows.map((row) => ({
    id: row.id,
    workItemId: row.workItemId,
    minutes: row.minutes,
    note: row.note,
    occurredAt: row.occurredAt.getTime(),
    author: actorOf(actors, row.createdBy),
    createdAt: row.createdAt.getTime(),
  }));
  const mappedActivities: Activity[] = activityRows.map((row) => {
    const data = row.data ?? {};
    return {
      id: row.id,
      kind: row.kind as ActivityKind,
      objectiveId: row.objectiveId,
      workItemId: row.workItemId,
      actor: actorOf(actors, row.actorId),
      data,
      summary: activitySummary(row.kind as ActivityKind, data),
      detail: typeof data.detail === "string" ? data.detail : null,
      createdAt: row.createdAt.getTime(),
    };
  });

  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    project,
    members: detail.members,
    objectives: objectiveRows.map(toObjective),
    workItems: workRows.map((row) => toWorkItem(row, actorOf(actors, row.ownerId))),
    checkIns: checkRows.map((row) => toCheckIn(row, actorOf(actors, row.createdBy))),
    comments: mappedComments,
    worklogs: mappedWorklogs,
    activities: mappedActivities,
    recurringSeries: seriesRows.map((row) => ({
      id: row.id,
      objectiveId: row.objectiveId,
      title: row.title,
      description: row.description,
      ownerId: row.ownerId,
      rrule: row.rrule,
      timezone: row.timezone,
      dtstart: row.dtstart.getTime(),
      allDay: row.allDay,
      reminderOffsetsMinutes: row.reminderOffsetsMinutes,
      active: row.active,
      materializedUntil: row.materializedUntil.getTime(),
      createdBy: row.createdBy,
      createdAt: row.createdAt.getTime(),
      updatedAt: row.updatedAt.getTime(),
    })),
    reminders: reminderRows.map((row) => ({
      id: row.id,
      workItemId: row.workItemId,
      userId: row.userId,
      offsetMinutes: row.offsetMinutes,
      remindAt: row.remindAt.getTime(),
      status: row.status,
      createdAt: row.createdAt.getTime(),
      updatedAt: row.updatedAt.getTime(),
    })),
  };
}
