import dayjs from "dayjs";
import { isPastDue } from "@pdca/shared";

export interface DueInfo {
  text: string;
  overdue: boolean;
}

export function formatDue(dueAt: number | null): DueInfo {
  if (dueAt === null) return { text: "无截止", overdue: false };

  const due = dayjs(dueAt);
  const now = dayjs();
  const overdue = isPastDue(dueAt, now.valueOf());
  const dayDiff = due.startOf("day").diff(now.startOf("day"), "day");

  let prefix: string;
  if (dayDiff === 0) prefix = "今天";
  else if (dayDiff === 1) prefix = "明天";
  else if (dayDiff === -1) prefix = "昨天";
  else prefix = due.format("MM-DD");

  return { text: `${prefix} ${due.format("HH:mm")}`, overdue };
}

export function formatTime(timestamp: number): string {
  return dayjs(timestamp).format("MM-DD HH:mm");
}

export function formatMinutes(minutes: number | null): string {
  if (minutes === null) return "";
  if (minutes < 60) return `${minutes} 分钟`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} 小时` : `${hours} 小时 ${rest} 分钟`;
}
