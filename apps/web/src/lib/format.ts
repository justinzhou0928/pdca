import dayjs from "dayjs";
import { isPastDue } from "@pdca/shared";

interface DueInfo {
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

export const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

export function getPageTitle(pathname: string): string {
  if (pathname.startsWith("/weekly")) return "周回顾";
  if (pathname.startsWith("/admin")) return "平台管理";
  if (pathname.startsWith("/act")) return "改进项";
  if (pathname.startsWith("/items/")) return "事项详情";
  if (pathname.startsWith("/items")) return "全部事项";
  return "今日总览";
}
