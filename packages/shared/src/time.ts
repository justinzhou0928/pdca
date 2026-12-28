/** Shared business-time helpers. The server process runs in its configured business timezone. */

export const DAY_MS = 86_400_000;
export const WEEK_MS = 7 * DAY_MS;

/** ISO week start (Monday 00:00 local time). */
export function isoWeekStart(ms: number): number {
  const date = new Date(ms);
  date.setHours(0, 0, 0, 0);
  const offset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - offset);
  return date.getTime();
}
