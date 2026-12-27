import dayjs from "dayjs";
import type {
  CheckInDecision,
  CheckInStatus,
  MetricDirection,
  ObjectiveStatus,
  WorkItemStatus,
} from "@pdca/shared";

export const OBJECTIVE_STATUS: Record<ObjectiveStatus, { label: string; tone: string }> = {
  on_track: { label: "正常推进", tone: "green" },
  caution: { label: "需要关注", tone: "amber" },
  off_track: { label: "已偏离", tone: "red" },
  achieved: { label: "已达成", tone: "blue" },
  cancelled: { label: "已终止", tone: "slate" },
};

export const CHECK_STATUS: Record<CheckInStatus, { label: string; tone: string }> = {
  on_track: { label: "正常推进", tone: "green" },
  caution: { label: "需要关注", tone: "amber" },
  off_track: { label: "已偏离", tone: "red" },
};

export const WORK_STATUS: Record<WorkItemStatus, { label: string; tone: string }> = {
  todo: { label: "待开始", tone: "slate" },
  doing: { label: "进行中", tone: "indigo" },
  done: { label: "已完成", tone: "green" },
  cancelled: { label: "已取消", tone: "slate" },
};

export const DECISION_LABEL: Record<CheckInDecision, string> = {
  continue: "继续推进",
  adjust: "调整计划",
  complete: "完成并复盘",
  stop: "终止",
};

export const DIRECTION_LABEL: Record<MetricDirection, string> = {
  lower_is_better: "越低越好",
  higher_is_better: "越高越好",
};

export function formatDate(ms: number | null | undefined, fallback = "未设置"): string {
  return ms == null ? fallback : dayjs(ms).format("MM月DD日");
}

export function formatDateTime(ms: number | null | undefined): string {
  return ms == null ? "—" : dayjs(ms).format("MM月DD日 HH:mm");
}

export function formatShortDate(ms: number | null | undefined): string {
  return ms == null ? "—" : dayjs(ms).format("MM-DD");
}

export function dateInputValue(ms: number | null | undefined): string {
  return ms == null ? "" : dayjs(ms).format("YYYY-MM-DD");
}

/** Date-only `<input type="date">` value → end-of-day local timestamp (for deadlines). */
export function endOfDayFromDateInput(value: string): number | null {
  if (!value) return null;
  const date = dayjs(`${value}T23:59:00`);
  return date.isValid() ? date.valueOf() : null;
}

/** Date-only input for check-in schedules defaults to 09:00 local. */
export function morningFromDateInput(value: string): number | null {
  if (!value) return null;
  const date = dayjs(`${value}T09:00:00`);
  return date.isValid() ? date.valueOf() : null;
}

/** Calendar due date + optional time → timestamp. All-day deadlines land on 23:59 local. */
export function dueAtFromInputs(date: string, time: string, allDay: boolean): number | null {
  if (!date) return null;
  const parsed = dayjs(allDay ? `${date}T23:59:00` : `${date}T${time || "18:00"}:00`);
  return parsed.isValid() ? parsed.valueOf() : null;
}

export function timeInputValue(ms: number | null | undefined): string {
  return ms == null ? "" : dayjs(ms).format("HH:mm");
}

/** Human-readable lead time, e.g. 0 → 准时, 60 → 提前 1 小时. */
export function reminderOffsetLabel(minutes: number): string {
  if (minutes <= 0) return "准时";
  if (minutes % 1440 === 0) return `提前 ${minutes / 1440} 天`;
  if (minutes % 60 === 0) return `提前 ${minutes / 60} 小时`;
  return `提前 ${minutes} 分钟`;
}
