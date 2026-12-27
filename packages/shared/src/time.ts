/** Shared business-time helpers. The server process runs in its configured business timezone. */

export const DAY_MS = 86_400_000;
export const WEEK_MS = 7 * DAY_MS;

export function startOfLocalDay(ms: number): number {
  const date = new Date(ms);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** Exact instant: the due moment has passed. */
export function isPastDue(dueAt: number | null, now: number = Date.now()): boolean {
  return dueAt !== null && dueAt < now;
}

/** ISO week start (Monday 00:00 local time). */
export function isoWeekStart(ms: number): number {
  const date = new Date(ms);
  date.setHours(0, 0, 0, 0);
  const offset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - offset);
  return date.getTime();
}

/** ISO weekday 1 (Mon) .. 7 (Sun). */
export function isoWeekday(ms: number): number {
  const day = new Date(ms).getDay();
  return day === 0 ? 7 : day;
}

export function addDays(ms: number, days: number): number {
  const date = new Date(ms);
  date.setDate(date.getDate() + days);
  return date.getTime();
}
