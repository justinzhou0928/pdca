import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { remindersApi } from "../api/client";
import { useProject } from "../lib/project";
import { Icon } from "../lib/ui";

/** Top-bar bell: in-app reminders only, never email or system notifications. */
export function ReminderBell() {
  const { currentProject } = useProject();
  const projectId = currentProject?.id;
  const navigate = useNavigate();
  const remindersQuery = useQuery({
    queryKey: ["reminders", projectId],
    queryFn: () => remindersApi.listDue(projectId!),
    enabled: Boolean(projectId),
    refetchInterval: 60_000,
  });
  const count = remindersQuery.data?.dueCount ?? 0;
  const label = count > 0 ? `界面内提醒 ${count} 条` : "界面内提醒";
  return (
    <button
      className={`icon-button reminder-bell${count > 0 ? " has-due" : ""}`}
      type="button"
      aria-label={label}
      title={count > 0 ? `${label}，点击查看今日页` : "界面内提醒"}
      onClick={() => navigate("/today")}
    >
      <Icon name="bell" />
      {count > 0 && <span className="reminder-count">{count > 99 ? "99+" : count}</span>}
    </button>
  );
}
