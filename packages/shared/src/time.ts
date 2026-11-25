/**
 * 时间口径集中在这里，避免服务端与前端各写一套「逾期」「本周」。
 * 全部按运行环境本地时区计算，与数据库连接串的 Asia/Shanghai 保持一致。
 */

export const DAY_MS = 86_400_000;
export const WEEK_MS = 7 * DAY_MS;

export function startOfLocalDay(ms: number): number {
  const date = new Date(ms);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** 精确到时刻：截止时间已过即为逾期。 */
export function isPastDue(dueAt: number | null, now: number = Date.now()): boolean {
  return dueAt !== null && dueAt < now;
}

/** 按天比较：早于今天 0 点才算逾期，用于「今日看板」这类按日分桶的视图。 */
export function isOverdueByDay(dueAt: number | null, now: number = Date.now()): boolean {
  return dueAt !== null && dueAt < startOfLocalDay(now);
}

/** ISO 周起点（周一 0 点）。 */
export function isoWeekStart(ms: number): number {
  const date = new Date(ms);
  date.setHours(0, 0, 0, 0);
  const offset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - offset);
  return date.getTime();
}
