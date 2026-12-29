import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { WorkItem, WorkItemStatus } from "@pdca/shared";
import { ApiError, objectivesApi, workItemsApi } from "../../api/client";
import { invalidateCalendarViews, invalidateObjectiveViews } from "../../lib/cache";
import { formatDate, WORK_STATUS } from "../../lib/format";
import { useProject } from "../../lib/project";
import { useToast } from "../../lib/toast";
import { Avatar, ErrorPanel, Icon, Loading, WorkStatusSelect } from "../../lib/ui";
import { PageHero } from "../../components/PageHero";
import { WorkItemDialog } from "./WorkItemDialog";

type Filter = "all" | WorkItemStatus;

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: "all", label: "common.all" },
  { value: "doing", label: "status.work.doing" },
  { value: "todo", label: "status.work.todo" },
  { value: "done", label: "status.work.done" },
  { value: "cancelled", label: "status.work.cancelled" },
];

export function WorkItemsPage() {
  const { t } = useTranslation();
  const { currentProject, can } = useProject();
  const projectId = currentProject?.id;
  const canCreate = can("work_item:create");
  const canUpdate = can("work_item:update");
  const queryClient = useQueryClient();
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>("all");
  const [keyword, setKeyword] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<WorkItem | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();

  const itemsQuery = useQuery({
    queryKey: ["work-items", projectId],
    queryFn: () => workItemsApi.list(projectId!),
    enabled: Boolean(projectId),
  });
  const objectivesQuery = useQuery({
    queryKey: ["objectives", projectId],
    queryFn: () => objectivesApi.list(projectId!),
    enabled: Boolean(projectId),
  });

  // Guides such as the reminder center link here with ?item=<id>. Editors see the task
  // detail; viewers still land on the task list. The query parameter is consumed once.
  const guidedItemId = Number(searchParams.get("item") ?? "");
  useEffect(() => {
    if (!canUpdate || !Number.isInteger(guidedItemId) || guidedItemId <= 0) return;
    const target = itemsQuery.data?.find((item) => item.id === guidedItemId);
    if (!target || editing?.id === guidedItemId) return;
    setEditing(target);
    const next = new URLSearchParams(searchParams);
    next.delete("item");
    setSearchParams(next, { replace: true });
  }, [canUpdate, guidedItemId, itemsQuery.data, editing, searchParams, setSearchParams]);

  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: number; status: WorkItemStatus }) => {
      if (!projectId) throw new Error(t("objectives.checkin.error.projectRequired"));
      return workItemsApi.update(projectId, id, { status });
    },
    onSuccess: async (item) => {
      if (projectId) {
        if (item.objectiveId) {
          await invalidateObjectiveViews(queryClient, projectId, item.objectiveId);
        } else {
          await invalidateCalendarViews(queryClient, projectId);
        }
      }
    },
    onError: (error) =>
      toast.showToast(error instanceof ApiError ? error.message : t("work.updateFailed")),
  });

  const items = itemsQuery.data ?? [];
  const objectives = new Map((objectivesQuery.data ?? []).map((item) => [item.id, item]));
  const counts: Record<Filter, number> = {
    all: items.length,
    doing: items.filter((item) => item.status === "doing").length,
    todo: items.filter((item) => item.status === "todo").length,
    done: items.filter((item) => item.status === "done").length,
    cancelled: items.filter((item) => item.status === "cancelled").length,
  };
  const q = keyword.trim().toLowerCase();
  const visible = useMemo(
    () =>
      items
        .filter((item) => filter === "all" || item.status === filter)
        .filter((item) => !q || item.title.toLowerCase().includes(q))
        .sort((a, b) => {
          const order: Record<WorkItemStatus, number> = {
            doing: 0,
            todo: 1,
            done: 2,
            cancelled: 3,
          };
          return (
            order[a.status] - order[b.status] ||
            (a.dueAt ?? Number.MAX_SAFE_INTEGER) - (b.dueAt ?? Number.MAX_SAFE_INTEGER)
          );
        }),
    [items, filter, q],
  );

  if (itemsQuery.isPending) return <Loading />;
  if (itemsQuery.isError) {
    return (
      <ErrorPanel
        message={t("work.page.loadFailed", { message: itemsQuery.error.message })}
        onRetry={() => void itemsQuery.refetch()}
      />
    );
  }

  return (
    <div className="page">
      <PageHero
        icon="tasks"
        eyebrow={t("work.page.eyebrow")}
        title={t("work.page.title")}
        subtitle={t("work.page.subtitle")}
        actions={
          canCreate ? (
            <button className="btn btn--primary" type="button" onClick={() => setCreating(true)}>
              <Icon name="plus" /> {t("work.page.create")}
            </button>
          ) : undefined
        }
      />

      <div className="filter-bar">
        {FILTERS.map((item) => (
          <button
            key={item.value}
            className={`filter-chip${filter === item.value ? " is-active" : ""}`}
            type="button"
            onClick={() => setFilter(item.value)}
          >
            {t(item.label)} <b>{counts[item.value]}</b>
          </button>
        ))}
        <input
          className="form-input"
          style={{ width: 190, height: 30, marginLeft: "auto", padding: "4px 9px" }}
          placeholder={t("work.filter.searchPlaceholder")}
          aria-label={t("work.filter.searchAria")}
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
      </div>

      <section className="card table-card">
        {visible.length === 0 ? (
          <div className="empty-panel">
            <strong>{t("work.empty.title")}</strong>
            {t("work.empty.body")}
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>{t("work.table.task")}</th>
                <th>{t("work.table.objective")}</th>
                <th>{t("work.table.owner")}</th>
                <th>{t("work.table.due")}</th>
                <th>{t("work.table.status")}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((item) => {
                const objective = item.objectiveId ? objectives.get(item.objectiveId) : null;
                return (
                  <tr key={item.id}>
                    <td>
                      {canUpdate ? (
                        <button
                          type="button"
                          className="cell-main work-title-button"
                          title={t("work.item.edit")}
                          onClick={() => setEditing(item)}
                        >
                          {item.parentId ? <span className="faint">└ </span> : null}
                          {item.title}
                        </button>
                      ) : (
                        <span className="cell-main">
                          {item.parentId ? <span className="faint">└ </span> : null}
                          {item.title}
                        </span>
                      )}
                      <span className="cell-sub">
                        {item.originCheckInId ? `${t("work.item.fromCheckIn")} · ` : ""}
                        {item.recurrenceSeriesId ? `${t("work.item.recurring")} · ` : ""}
                        {item.reminderOffsetsMinutes.length > 0
                          ? `${t("work.item.hasReminders")} · `
                          : ""}
                        {item.status === "cancelled"
                          ? t("status.work.cancelled")
                          : WORK_STATUS[item.status].label}
                      </span>
                    </td>
                    <td>
                      {objective ? (
                        <Link to={`/objectives/${objective.id}`}>{objective.title}</Link>
                      ) : (
                        <span className="faint">{t("work.item.standalone")}</span>
                      )}
                    </td>
                    <td>
                      <span className="cell-owner">
                        <Avatar actor={item.owner} size="sm" />
                        {item.owner?.name ?? t("common.unassigned")}
                      </span>
                    </td>
                    <td>{formatDate(item.dueAt)}</td>
                    <td>
                      {canUpdate ? (
                        <WorkStatusSelect
                          value={item.status}
                          disabled={updateStatus.isPending}
                          onChange={(status) => updateStatus.mutate({ id: item.id, status })}
                        />
                      ) : (
                        <span className="task-status-text">{WORK_STATUS[item.status].label}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
      {creating && canCreate && (
        <WorkItemDialog objectiveId={null} onClose={() => setCreating(false)} />
      )}
      {editing && canUpdate && (
        <WorkItemDialog
          objectiveId={editing.objectiveId}
          existing={editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
