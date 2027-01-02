import dayjs from "dayjs";
import type {
  CheckInDecision,
  CheckInStatus,
  MetricDirection,
  ObjectivePriority,
  ObjectiveStatus,
  WorkItemStatus,
} from "@pdca/shared";
import i18n from "../i18n";

function status(key: string, tone: string): { label: string; tone: string } {
  return {
    tone,
    get label() {
      return i18n.t(key);
    },
  };
}

export const OBJECTIVE_STATUS: Record<ObjectiveStatus, { label: string; tone: string }> = {
  on_track: status("status.objective.on_track", "green"),
  caution: status("status.objective.caution", "amber"),
  off_track: status("status.objective.off_track", "red"),
  achieved: status("status.objective.achieved", "blue"),
  cancelled: status("status.objective.cancelled", "slate"),
};

export const OBJECTIVE_PRIORITY: Record<ObjectivePriority, { label: string; tone: string }> = {
  p1: status("objectives.priority.p1", "red"),
  p2: status("objectives.priority.p2", "indigo"),
  p3: status("objectives.priority.p3", "slate"),
};

export const CHECK_STATUS: Record<CheckInStatus, { label: string; tone: string }> = {
  on_track: status("status.objective.on_track", "green"),
  caution: status("status.objective.caution", "amber"),
  off_track: status("status.objective.off_track", "red"),
};

export const WORK_STATUS: Record<WorkItemStatus, { label: string; tone: string }> = {
  todo: status("status.work.todo", "slate"),
  doing: status("status.work.doing", "indigo"),
  done: status("status.work.done", "green"),
  cancelled: status("status.work.cancelled", "slate"),
};

export const DECISION_LABEL: Record<CheckInDecision, string> = {
  get continue() {
    return i18n.t("decision.continue");
  },
  get adjust() {
    return i18n.t("decision.adjust");
  },
  get complete() {
    return i18n.t("decision.complete");
  },
  get stop() {
    return i18n.t("decision.stop");
  },
};

export const DIRECTION_LABEL: Record<MetricDirection, string> = {
  get lower_is_better() {
    return i18n.t("direction.lower_is_better");
  },
  get higher_is_better() {
    return i18n.t("direction.higher_is_better");
  },
};

function currentLocale(): string {
  return i18n.resolvedLanguage ?? i18n.language ?? "en";
}

export function formatDate(
  ms: number | null | undefined,
  fallback = i18n.t("common.notSet"),
): string {
  if (ms == null) return fallback;
  return new Intl.DateTimeFormat(currentLocale(), { month: "short", day: "numeric" }).format(ms);
}

export function formatDateTime(ms: number | null | undefined): string {
  if (ms == null) return "—";
  return new Intl.DateTimeFormat(currentLocale(), {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(ms);
}

export function formatShortDate(ms: number | null | undefined): string {
  return ms == null ? "—" : dayjs(ms).format("MM-DD");
}

export function formatWeekday(ms: number | Date): string {
  return new Intl.DateTimeFormat(currentLocale(), { weekday: "long" }).format(ms);
}

export function formatWeekdayShort(ms: number | Date): string {
  return new Intl.DateTimeFormat(currentLocale(), { weekday: "short" }).format(ms);
}

export function formatWeekdayNarrow(ms: number | Date): string {
  return new Intl.DateTimeFormat(currentLocale(), { weekday: "narrow" }).format(ms);
}

export function formatLongDate(ms: number | Date): string {
  return new Intl.DateTimeFormat(currentLocale(), {
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(ms);
}

export function formatMonthDay(ms: number | Date): string {
  return new Intl.DateTimeFormat(currentLocale(), { month: "long", day: "numeric" }).format(ms);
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
  if (minutes <= 0) return i18n.t("reminder.exact");
  if (minutes % 1440 === 0) return i18n.t("reminder.daysBefore", { count: minutes / 1440 });
  if (minutes % 60 === 0) return i18n.t("reminder.hoursBefore", { count: minutes / 60 });
  return i18n.t("reminder.minutesBefore", { count: minutes });
}
