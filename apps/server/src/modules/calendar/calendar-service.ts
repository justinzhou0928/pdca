import { and, asc, eq, gte, inArray, isNotNull, lt, lte, ne } from "drizzle-orm";
import type {
  CalendarEvent,
  CalendarEventKind,
  CalendarReminder,
  CalendarResponse,
  CalendarScope,
  ObjectiveStatus,
  WorkItemStatus,
} from "@pdca/shared";
import type { PgDb, ProjectContext } from "../../infra/db.js";
import { actorOf, loadActors } from "../../infra/actors.js";
import { listObjectives } from "../objectives/service.js";
import { workItems } from "../work/schema.js";
import { reminders } from "./schema.js";

interface CalendarQuery {
  from: number;
  to: number;
  scope: CalendarScope;
}

function workItemEventKind(
  row: { status: WorkItemStatus; recurrenceSeriesId: string | null },
  overdue: boolean,
): CalendarEventKind {
  if (row.status === "done") return "done";
  if (overdue) return "overdue";
  return row.recurrenceSeriesId ? "recurring" : "task";
}

export async function getCalendarEvents(
  db: PgDb,
  ctx: ProjectContext,
  query: CalendarQuery,
  now: Date = new Date(),
): Promise<CalendarResponse> {
  const fromDate = new Date(query.from);
  const toDate = new Date(query.to);

  const scopeCondition = query.scope === "mine" ? eq(workItems.ownerId, ctx.userId) : undefined;

  const rows = await db
    .select()
    .from(workItems)
    .where(
      and(
        eq(workItems.projectId, ctx.projectId),
        isNotNull(workItems.dueAt),
        gte(workItems.dueAt, fromDate),
        lte(workItems.dueAt, toDate),
        ne(workItems.status, "cancelled"),
        scopeCondition,
      ),
    )
    .orderBy(asc(workItems.dueAt), asc(workItems.id));

  const overdueRows = await db
    .select()
    .from(workItems)
    .where(
      and(
        eq(workItems.projectId, ctx.projectId),
        isNotNull(workItems.dueAt),
        lt(workItems.dueAt, now),
        inArray(workItems.status, ["todo", "doing"]),
        scopeCondition,
      ),
    )
    .orderBy(asc(workItems.dueAt), asc(workItems.id))
    .limit(50);

  const allRows = [...rows, ...overdueRows];
  const workIds = [...new Set(allRows.map((row) => row.id))];
  const actorIds = [
    ...new Set(allRows.map((row) => row.ownerId).filter((id): id is string => Boolean(id))),
  ];
  const actors = await loadActors(db, actorIds);
  // Calendar completeness must not inherit the objectives API page cap.
  const objectives = await listObjectives(db, ctx.projectId, {}, { limit: null });

  let reminderRows: Array<typeof reminders.$inferSelect> = [];
  if (workIds.length > 0) {
    reminderRows = await db
      .select()
      .from(reminders)
      .where(
        and(
          eq(reminders.projectId, ctx.projectId),
          eq(reminders.userId, ctx.userId),
          inArray(reminders.workItemId, workIds),
        ),
      )
      .orderBy(asc(reminders.remindAt), asc(reminders.id));
  }
  const remindersByWorkItem = new Map<number, CalendarReminder[]>();
  for (const reminder of reminderRows) {
    const target = remindersByWorkItem.get(reminder.workItemId) ?? [];
    target.push({
      id: reminder.id,
      offsetMinutes: reminder.offsetMinutes,
      remindAt: reminder.remindAt.getTime(),
      status: reminder.status,
    });
    remindersByWorkItem.set(reminder.workItemId, target);
  }

  const objectiveById = new Map(objectives.map((objective) => [objective.id, objective]));

  const toWorkEvent = (row: (typeof rows)[number]): CalendarEvent | null => {
    if (!row.dueAt) return null;
    const overdue =
      row.dueAt.getTime() < now.getTime() && (row.status === "todo" || row.status === "doing");
    return {
      key: `work:${row.id}`,
      kind: workItemEventKind(row, overdue),
      id: row.id,
      title: row.title,
      at: row.dueAt.getTime(),
      allDay: row.allDay,
      status: row.status,
      owner: actorOf(actors, row.ownerId),
      objectiveId: row.objectiveId,
      objectiveTitle: row.objectiveId ? (objectiveById.get(row.objectiveId)?.title ?? null) : null,
      // Tasks inherit the owning objective's progress; standalone tasks have none.
      progress: row.objectiveId
        ? (objectiveById.get(row.objectiveId)?.progress.percent ?? null)
        : null,
      overdue,
      recurrenceSeriesId: row.recurrenceSeriesId,
      occurrenceAt: row.occurrenceAt?.getTime() ?? null,
      reminders: remindersByWorkItem.get(row.id) ?? [],
    };
  };

  const events: CalendarEvent[] = [];
  for (const row of rows) {
    const event = toWorkEvent(row);
    if (event) events.push(event);
  }
  for (const objective of objectives) {
    const at = objective.nextCheckAt;
    if (
      at == null ||
      !["on_track", "caution", "off_track"].includes(objective.status) ||
      at < query.from ||
      at > query.to
    ) {
      continue;
    }
    events.push({
      key: `checkin:${objective.id}`,
      kind: "checkin",
      id: objective.id,
      title: `目标检查 · ${objective.title}`,
      at,
      allDay: false,
      status: objective.status as ObjectiveStatus,
      owner: objective.owner,
      objectiveId: objective.id,
      objectiveTitle: objective.title,
      progress: objective.progress.percent,
      overdue: at < now.getTime(),
      recurrenceSeriesId: null,
      occurrenceAt: null,
      reminders: [],
    });
  }
  for (const objective of objectives) {
    const at = objective.dueAt;
    const active = ["on_track", "caution", "off_track"].includes(objective.status);
    if (at == null || !active || at < query.from || at > query.to) continue;
    events.push({
      key: `objective-due:${objective.id}`,
      kind: "objective_due",
      id: objective.id,
      title: `目标截止 · ${objective.title}`,
      at,
      allDay: true,
      status: objective.status as ObjectiveStatus,
      owner: objective.owner,
      objectiveId: objective.id,
      objectiveTitle: objective.title,
      progress: objective.progress.percent,
      overdue: at < now.getTime(),
      recurrenceSeriesId: null,
      occurrenceAt: null,
      reminders: [],
    });
  }
  events.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));

  const overdueEvents: CalendarEvent[] = [];
  for (const row of overdueRows) {
    const event = toWorkEvent(row);
    if (event) overdueEvents.push({ ...event, kind: "overdue", overdue: true });
  }

  return { events, overdue: overdueEvents };
}
