import type { ActivityKind } from "@pdca/shared";

const CHECK_STATUS_LABEL: Record<string, string> = {
  on_track: "正常推进",
  caution: "需要关注",
  off_track: "已偏离",
};

const WORK_STATUS_LABEL: Record<string, string> = {
  todo: "待开始",
  doing: "进行中",
  done: "已完成",
  cancelled: "已取消",
};

const stringValue = (data: Record<string, unknown>, key: string): string =>
  typeof data[key] === "string"
    ? (data[key] as string)
    : typeof data[key] === "number"
      ? String(data[key])
      : "";

/** Human-readable projection for the read-only activity feed. */
export function activitySummary(kind: ActivityKind, data: Record<string, unknown>): string {
  switch (kind) {
    case "objective.created":
      return `创建目标「${stringValue(data, "title")}」`;
    case "objective.updated":
      return "更新了目标";
    case "objective.reopened":
      return `重开目标「${stringValue(data, "title")}」`;
    case "objective.closed":
      return data.outcome === "achieved"
        ? `完成目标「${stringValue(data, "title")}」并提交复盘`
        : `终止目标「${stringValue(data, "title")}」`;
    case "check_in.created":
      return `提交检查 · ${CHECK_STATUS_LABEL[stringValue(data, "status")] ?? "检查"}`;
    case "work_item.created":
      return `创建任务「${stringValue(data, "title")}」`;
    case "work_item.updated":
      return `更新任务「${stringValue(data, "title")}」`;
    case "work_item.status_changed":
      return `将「${stringValue(data, "title")}」从「${WORK_STATUS_LABEL[stringValue(data, "from")] ?? ""}」移到「${WORK_STATUS_LABEL[stringValue(data, "to")] ?? ""}」`;
    case "work_item.reordered":
      return "调整了任务顺序";
    case "comment.created":
      return "评论了目标";
    case "worklog.created":
      return `记录 ${stringValue(data, "minutes")} 分钟工时`;
    default:
      return "更新了动态";
  }
}
