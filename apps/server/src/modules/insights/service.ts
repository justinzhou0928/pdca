import dayjs from "dayjs";
import isoWeek from "dayjs/plugin/isoWeek.js";
import { and, eq, gte, lte } from "drizzle-orm";
import { isoWeekStart, WEEK_MS, type TodayDashboard, type WeeklyDashboard } from "@pdca/shared";
import type { PgDb } from "../../infra/db.js";
import { badRequest } from "../../infra/errors.js";
import { loadActors, actorOf } from "../../infra/actors.js";
import { checkIns } from "../objectives/schema.js";
import { toCheckIn } from "../objectives/dto.js";
import { listObjectives } from "../objectives/service.js";
import { listWorkItems } from "../work/service.js";

dayjs.extend(isoWeek);

function resolveWeekStart(input: string | undefined, now: number): dayjs.Dayjs {
  if (!input) return dayjs(isoWeekStart(now));
  const match = /^(\d{4})-W(\d{2})$/.exec(input);
  if (!match) throw badRequest("week 格式应为 YYYY-Www");
  const year = Number(match[1]);
  const week = Number(match[2]);
  if (week < 1 || week > 53) throw badRequest("week 序号超出范围");
  const start = dayjs(`${year}-01-04`)
    .startOf("isoWeek")
    .add(week - 1, "week");
  if (start.isoWeekYear() !== year || start.isoWeek() !== week) {
    throw badRequest("该年份不存在这个 ISO 周");
  }
  return start;
}

export async function getTodayDashboard(
  db: PgDb,
  projectId: string,
  now: number = Date.now(),
): Promise<TodayDashboard> {
  const allObjectives = await listObjectives(db, projectId, { status: "active" }, { limit: null });
  const allWorkItems = await listWorkItems(db, projectId, {});
  const horizon = now + WEEK_MS;

  const workItems = allWorkItems
    .filter(
      (item) =>
        item.status === "doing" ||
        (item.status === "todo" && item.dueAt !== null && item.dueAt <= horizon),
    )
    .sort((a, b) => {
      const aDue = a.dueAt ?? Number.MAX_SAFE_INTEGER;
      const bDue = b.dueAt ?? Number.MAX_SAFE_INTEGER;
      return aDue - bDue || a.id - b.id;
    });

  const checkInsDue = allObjectives
    .filter((objective) => objective.nextCheckAt !== null && objective.nextCheckAt <= horizon)
    .sort((a, b) => (a.nextCheckAt ?? 0) - (b.nextCheckAt ?? 0));

  return {
    date: dayjs(now).format("YYYY-MM-DD"),
    workItems,
    checkIns: checkInsDue,
  };
}

export async function getWeeklyDashboard(
  db: PgDb,
  projectId: string,
  weekInput?: string,
  now: number = Date.now(),
): Promise<WeeklyDashboard> {
  const start = resolveWeekStart(weekInput, now);
  const from = start.valueOf();
  const to = start.add(7, "day").valueOf() - 1;

  const objectives = await listObjectives(db, projectId, {}, { limit: null });
  const allWorkItems = await listWorkItems(db, projectId, {});
  const objectiveById = new Map(objectives.map((objective) => [objective.id, objective]));

  const pendingCheckIns = objectives
    .filter(
      (objective) =>
        (objective.status === "on_track" ||
          objective.status === "caution" ||
          objective.status === "off_track") &&
        objective.nextCheckAt !== null &&
        objective.nextCheckAt <= to,
    )
    .sort((a, b) => (a.nextCheckAt ?? 0) - (b.nextCheckAt ?? 0));

  const checkInRows = await db
    .select()
    .from(checkIns)
    .where(
      and(
        eq(checkIns.projectId, projectId),
        gte(checkIns.createdAt, new Date(from)),
        lte(checkIns.createdAt, new Date(to)),
      ),
    )
    .orderBy(checkIns.createdAt, checkIns.id);
  const actors = await loadActors(
    db,
    checkInRows.map((row) => row.createdBy),
  );
  const completedCheckIns = checkInRows.flatMap((row) => {
    const objective = objectiveById.get(row.objectiveId);
    if (!objective) return [];
    return [{ checkIn: toCheckIn(row, actorOf(actors, row.createdBy)), objective }];
  });
  const checkInIds = new Set(checkInRows.map((row) => row.id));
  const followUps = allWorkItems.filter(
    (item) =>
      item.originCheckInId !== null &&
      checkInIds.has(item.originCheckInId) &&
      (item.status === "todo" || item.status === "doing"),
  );

  return {
    week: `${start.isoWeekYear()}-W${String(start.isoWeek()).padStart(2, "0")}`,
    period: { from, to },
    pendingCheckIns,
    completedCheckIns,
    followUps,
    counts: {
      pendingChecks: pendingCheckIns.length,
      completedChecks: completedCheckIns.length,
      followUps: followUps.length,
    },
  };
}
