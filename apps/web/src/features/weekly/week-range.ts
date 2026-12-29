import dayjs from "dayjs";
import isoWeek from "dayjs/plugin/isoWeek.js";

dayjs.extend(isoWeek);

const WEEK_KEY = /^(\d{4})-W(\d{2})$/;

/** Parse a server ISO week key ("YYYY-Www") as a browser-independent civil date. */
export function weekStart(week: string): dayjs.Dayjs | null {
  const match = WEEK_KEY.exec(week);
  if (!match) return null;
  const year = Number(match[1]);
  const weekNumber = Number(match[2]);
  if (weekNumber < 1 || weekNumber > 53) return null;
  const start = dayjs(`${year}-01-04`)
    .startOf("isoWeek")
    .add(weekNumber - 1, "week");
  if (start.isoWeekYear() !== year || start.isoWeek() !== weekNumber) return null;
  return start;
}

/** Previous/next navigation works on week keys, never on converted UTC instants. */
export function shiftIsoWeek(week: string, delta: number): string | null {
  const start = weekStart(week);
  if (!start) return null;
  const shifted = start.add(delta * 7, "day");
  return `${shifted.isoWeekYear()}-W${String(shifted.isoWeek()).padStart(2, "0")}`;
}

export function isoWeekBounds(week: string): { start: dayjs.Dayjs; end: dayjs.Dayjs } | null {
  const start = weekStart(week);
  if (!start) return null;
  return { start, end: start.add(6, "day") };
}
