import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
  { value: "all", label: "全部" },
  { value: "doing", label: "进行中" },
  { value: "todo", label: "待开始" },
  { value: "done", label: "已完成" },
  { value: "cancelled", label: "已取消" },
];

export function WorkItemsPage() {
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

  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: number; status: WorkItemStatus }) => {
      if (!projectId) throw new Error("请选择项目");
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
    onError: (error) => toast.showToast(error instanceof ApiError ? error.message : "更新状态失败"),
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
        message={`任务加载失败：${itemsQuery.error.message}`}
        onRetry={() => void itemsQuery.refetch()}
      />
    );
  }

  return (
    <div className="page">
      <PageHero
        icon="tasks"
        eyebrow="任务 · Work items"
        title="所有行动项"
        subtitle="任务可以在目标下拆成子任务，也可以独立存在。状态、负责人和截止日期都在这里。"
        actions={
          canCreate ? (
            <button className="btn btn--primary" type="button" onClick={() => setCreating(true)}>
              <Icon name="plus" /> 新建任务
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
            {item.label} <b>{counts[item.value]}</b>
          </button>
        ))}
        <input
          className="form-input"
          style={{ width: 190, height: 30, marginLeft: "auto", padding: "4px 9px" }}
          placeholder="搜索任务…"
          aria-label="搜索任务"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
      </div>

      <section className="card table-card">
        {visible.length === 0 ? (
          <div className="empty-panel">
            <strong>没有符合条件的任务</strong>换一个筛选条件，或者到目标详情里添加任务。
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>任务</th>
                <th>所属目标</th>
                <th>负责人</th>
                <th>截止</th>
                <th>状态</th>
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
                          title="编辑任务"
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
                        {item.originCheckInId ? "来自检查 · " : ""}
                        {item.recurrenceSeriesId ? "定期 · " : ""}
                        {item.reminderOffsetsMinutes.length > 0 ? "有提醒 · " : ""}
                        {item.status === "cancelled" ? "已取消" : WORK_STATUS[item.status].label}
                      </span>
                    </td>
                    <td>
                      {objective ? (
                        <Link to={`/objectives/${objective.id}`}>{objective.title}</Link>
                      ) : (
                        <span className="faint">独立任务</span>
                      )}
                    </td>
                    <td>
                      <span className="cell-owner">
                        <Avatar actor={item.owner} size="sm" />
                        {item.owner?.name ?? "未分配"}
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
