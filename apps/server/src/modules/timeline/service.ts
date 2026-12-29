import { and, desc, eq } from "drizzle-orm";
import type { Activity, ActivityKind, Comment, ObjectiveActivityPage } from "@pdca/shared";
import type { PgDb } from "../../infra/db.js";
import { actorOf, loadActors } from "../../infra/actors.js";
import { badRequest, notFound } from "../../infra/errors.js";
import { objectives } from "../objectives/schema.js";
import { activities, comments } from "./schema.js";
import { activitySummary } from "./activity.js";
import { writeActivity } from "./write.js";

type CommentRow = typeof comments.$inferSelect;
type ActivityRow = typeof activities.$inferSelect;

function toComment(row: CommentRow, author: Comment["author"]): Comment {
  return {
    id: row.id,
    objectiveId: row.objectiveId,
    body: row.body,
    author,
    createdAt: row.createdAt.getTime(),
    updatedAt: row.updatedAt.getTime(),
  };
}

function toActivity(row: ActivityRow, actor: Activity["actor"]): Activity {
  const data = row.data ?? {};
  const detailValue = typeof data.detail === "string" ? data.detail : null;
  return {
    id: row.id,
    kind: row.kind as ActivityKind,
    objectiveId: row.objectiveId,
    workItemId: row.workItemId,
    actor,
    data,
    summary: activitySummary(row.kind as ActivityKind, data),
    detail: detailValue,
    createdAt: row.createdAt.getTime(),
  };
}

/** Reads the objective timeline: human comments and immutable system activity. */
export async function listObjectiveActivity(
  db: PgDb,
  projectId: string,
  objectiveId: number,
): Promise<ObjectiveActivityPage> {
  const objective = (
    await db
      .select({ id: objectives.id })
      .from(objectives)
      .where(and(eq(objectives.projectId, projectId), eq(objectives.id, objectiveId)))
      .limit(1)
  )[0];
  if (!objective) throw notFound("目标不存在");

  const commentRows = await db
    .select()
    .from(comments)
    .where(and(eq(comments.projectId, projectId), eq(comments.objectiveId, objectiveId)))
    .orderBy(desc(comments.createdAt), desc(comments.id))
    .limit(500);
  const activityRows = await db
    .select()
    .from(activities)
    .where(and(eq(activities.projectId, projectId), eq(activities.objectiveId, objectiveId)))
    .orderBy(desc(activities.createdAt), desc(activities.id))
    .limit(500);

  const actors = await loadActors(db, [
    ...commentRows.map((row) => row.authorId),
    ...activityRows.map((row) => row.actorId),
  ]);

  return {
    comments: commentRows.map((row) => toComment(row, actorOf(actors, row.authorId))),
    activities: activityRows.map((row) => toActivity(row, actorOf(actors, row.actorId))),
  };
}

/** Add a human progress note/discussion to an objective in the active project. */
export async function addComment(
  db: PgDb,
  projectId: string,
  actorId: string,
  objectiveId: number,
  body: string,
): Promise<Comment> {
  const trimmed = body.trim();
  if (!trimmed) throw badRequest("评论不能为空");
  if (trimmed.length > 4000) throw badRequest("评论最多 4000 个字符");
  const objective = (
    await db
      .select({ id: objectives.id })
      .from(objectives)
      .where(and(eq(objectives.projectId, projectId), eq(objectives.id, objectiveId)))
      .limit(1)
  )[0];
  if (!objective) throw notFound("目标不存在");

  const now = new Date();
  const inserted = (
    await db
      .insert(comments)
      .values({
        projectId,
        objectiveId,
        authorId: actorId,
        body: trimmed,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
  )[0];
  if (!inserted) throw notFound("目标不存在");
  await writeActivity(db, {
    projectId,
    objectiveId,
    actorId,
    kind: "comment.created",
    data: { detail: trimmed },
    now,
  });
  const actors = await loadActors(db, [inserted.authorId]);
  return toComment(inserted, actorOf(actors, inserted.authorId));
}
