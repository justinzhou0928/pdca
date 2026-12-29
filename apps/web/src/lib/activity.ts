import type { Activity, ActivityKind } from "@pdca/shared";
import i18n from "../i18n";

function text(data: Record<string, unknown>, key: string): string {
  const value = data[key];
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

const WORK_STATUSES = new Set(["todo", "doing", "done", "cancelled"]);
const CHECK_STATUSES = new Set(["on_track", "caution", "off_track"]);

function workStatus(value: string): string {
  return WORK_STATUSES.has(value) ? i18n.t(`status.work.${value}`) : value;
}

function checkStatus(value: string): string {
  return CHECK_STATUSES.has(value) ? i18n.t(`status.objective.${value}`) : value;
}

/** Localized presentation of a system activity. Stored kinds/data stay language-neutral. */
export function activitySummaryText(activity: Pick<Activity, "kind" | "data">): string {
  const data = activity.data ?? {};
  const kind: ActivityKind = activity.kind;
  switch (kind) {
    case "objective.created":
      return i18n.t("activity.objective.created", { title: text(data, "title") });
    case "objective.updated":
      return i18n.t("activity.objective.updated");
    case "objective.reopened":
      return i18n.t("activity.objective.reopened", { title: text(data, "title") });
    case "objective.closed":
      return data.outcome === "achieved"
        ? i18n.t("activity.objective.closedAchieved", { title: text(data, "title") })
        : i18n.t("activity.objective.closedCancelled", { title: text(data, "title") });
    case "check_in.created":
      return i18n.t("activity.checkIn.created", { status: checkStatus(text(data, "status")) });
    case "work_item.created":
      return i18n.t("activity.workItem.created", { title: text(data, "title") });
    case "work_item.updated":
      return i18n.t("activity.workItem.updated", { title: text(data, "title") });
    case "work_item.status_changed":
      return i18n.t("activity.workItem.statusChanged", {
        title: text(data, "title"),
        from: workStatus(text(data, "from")),
        to: workStatus(text(data, "to")),
      });
    case "work_item.reordered":
      return i18n.t("activity.workItem.reordered");
    case "comment.created":
      return i18n.t("activity.comment.created");
    case "worklog.created":
      return i18n.t("activity.worklog.created", { minutes: text(data, "minutes") });
    default:
      return i18n.t("activity.updated");
  }
}
