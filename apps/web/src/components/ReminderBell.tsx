import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { remindersApi } from "../api/client";
import { useProject } from "../lib/project";
import { Icon } from "../lib/ui";
import { ReminderCenter } from "./ReminderCenter";

/** Top-bar bell: lists in-app reminders; desktop system notifications are a separate bridge. */
export function ReminderBell() {
  const { t } = useTranslation();
  const { currentProject } = useProject();
  const projectId = currentProject?.id;
  const [open, setOpen] = useState(false);
  const remindersQuery = useQuery({
    queryKey: ["reminders", projectId],
    queryFn: () => remindersApi.listDue(projectId!),
    enabled: Boolean(projectId),
    refetchInterval: 60_000,
  });
  const count = remindersQuery.data?.dueCount ?? 0;
  const label = count > 0 ? t("today.bell.label", { count }) : t("today.bell.none");
  return (
    <>
      <button
        className={`icon-button reminder-bell${count > 0 ? " has-due" : ""}`}
        type="button"
        aria-label={label}
        title={count > 0 ? t("today.bell.title", { count }) : t("today.bell.noneTitle")}
        onClick={() => setOpen(true)}
      >
        <Icon name="bell" />
        {count > 0 && <span className="reminder-count">{count > 99 ? "99+" : count}</span>}
      </button>
      {open && <ReminderCenter onClose={() => setOpen(false)} />}
    </>
  );
}
