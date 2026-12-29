import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { ReminderItem } from "@pdca/shared";
import { ApiError, remindersApi } from "../api/client";
import { invalidateProjectViews } from "../lib/cache";
import { formatDateTime, reminderOffsetLabel, WORK_STATUS } from "../lib/format";
import { useProject } from "../lib/project";
import { useToast } from "../lib/toast";
import { Icon, Modal } from "../lib/ui";

interface ReminderGroup {
  item: ReminderItem;
  reminderIds: number[];
  offsets: number[];
}

function groupByWorkItem(items: ReminderItem[]): ReminderGroup[] {
  const groups = new Map<number, ReminderGroup>();
  for (const item of items) {
    const existing = groups.get(item.workItemId);
    if (existing) {
      existing.reminderIds.push(item.id);
      if (!existing.offsets.includes(item.offsetMinutes)) existing.offsets.push(item.offsetMinutes);
    } else {
      groups.set(item.workItemId, {
        item,
        reminderIds: [item.id],
        offsets: [item.offsetMinutes],
      });
    }
  }
  return [...groups.values()];
}

/** Lists due reminders and only manages reminder state; task changes belong to the task domain. */
export function ReminderCenter({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { currentProject } = useProject();
  const projectId = currentProject?.id;
  const queryClient = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<{ workItemId: number; action: "snooze" | "read" } | null>(null);

  const query = useQuery({
    queryKey: ["reminders", projectId],
    queryFn: () => remindersApi.listDue(projectId!),
    enabled: Boolean(projectId),
    refetchInterval: 60_000,
  });
  const groups = useMemo(() => groupByWorkItem(query.data?.items ?? []), [query.data?.items]);

  async function refreshViews(): Promise<void> {
    if (!projectId) return;
    await invalidateProjectViews(queryClient, projectId);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["objective"] }),
      queryClient.invalidateQueries({ queryKey: ["objective-work-items"] }),
      queryClient.invalidateQueries({ queryKey: ["objective-check-ins"] }),
      queryClient.invalidateQueries({ queryKey: ["objective-activity"] }),
    ]);
  }

  async function acknowledge(group: ReminderGroup): Promise<void> {
    if (!projectId) return;
    setBusy({ workItemId: group.item.workItemId, action: "read" });
    try {
      await Promise.all(group.reminderIds.map((id) => remindersApi.read(projectId, id)));
      await refreshViews();
      toast.showToast(t("reminders.acked"));
    } catch (cause) {
      toast.showToast(cause instanceof ApiError ? cause.message : t("reminders.failed"));
    } finally {
      setBusy(null);
    }
  }

  async function snooze(group: ReminderGroup): Promise<void> {
    if (!projectId) return;
    setBusy({ workItemId: group.item.workItemId, action: "snooze" });
    try {
      await Promise.all(group.reminderIds.map((id) => remindersApi.snooze(projectId, id, 10)));
      await refreshViews();
      toast.showToast(t("reminders.snoozed"));
    } catch (cause) {
      toast.showToast(cause instanceof ApiError ? cause.message : t("reminders.failed"));
    } finally {
      setBusy(null);
    }
  }

  function openTask(group: ReminderGroup): void {
    navigate(`/tasks?item=${group.item.workItemId}`);
    onClose();
  }

  const dueCount = query.data?.dueCount ?? 0;

  return (
    <Modal
      title={t("reminders.title")}
      subtitle={
        groups.length > 0 ? t("reminders.subtitle", { count: dueCount }) : t("reminders.empty.body")
      }
      onClose={onClose}
      wide
    >
      <div className="reminder-center" aria-busy={query.isFetching}>
        {query.isPending ? (
          <div className="empty-panel">{t("reminders.loading")}</div>
        ) : query.isError ? (
          <div className="empty-panel">
            <strong>{t("reminders.failed")}</strong>
            <button className="btn btn--small" type="button" onClick={() => void query.refetch()}>
              {t("common.retry")}
            </button>
          </div>
        ) : groups.length === 0 ? (
          <div className="empty-panel">
            <Icon name="check-circle" />
            <strong>{t("reminders.empty.title")}</strong>
            {t("reminders.empty.body")}
          </div>
        ) : (
          <ul className="reminder-center__list">
            {groups.map((group) => {
              const item = group.item;
              const isBusy = busy?.workItemId === item.workItemId;
              return (
                <li key={item.workItemId} className="reminder-center__item">
                  <div className="reminder-center__main">
                    <strong>{item.title}</strong>
                    <span className="reminder-center__meta">
                      <Icon name="clock" />
                      {item.dueAt
                        ? t("today.rail.dueAt", { date: formatDateTime(item.dueAt) })
                        : t("reminders.noDueDate")}
                      <span className="reminder-center__status">
                        {WORK_STATUS[item.taskStatus].label}
                      </span>
                    </span>
                    <span className="reminder-center__offsets">
                      <Icon name="bell" />
                      {group.offsets.map(reminderOffsetLabel).join(", ")}
                    </span>
                  </div>
                  <div className="reminder-center__actions">
                    <button
                      className="btn btn--text btn--small"
                      type="button"
                      onClick={() => openTask(group)}
                    >
                      {t("reminders.open")}
                    </button>
                    <button
                      className="btn btn--text btn--small"
                      type="button"
                      disabled={Boolean(busy)}
                      onClick={() => void snooze(group)}
                    >
                      {isBusy && busy?.action === "snooze"
                        ? t("reminders.snoozing")
                        : t("reminders.snooze")}
                    </button>
                    <button
                      className="btn btn--primary btn--small"
                      type="button"
                      disabled={Boolean(busy)}
                      onClick={() => void acknowledge(group)}
                    >
                      {isBusy && busy?.action === "read"
                        ? t("reminders.acking")
                        : t("reminders.ack")}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}
