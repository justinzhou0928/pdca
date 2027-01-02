import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { WorkItem, WorkItemNode, WorkItemStatus } from "@pdca/shared";
import { ApiError, workItemsApi } from "../../api/client";
import { invalidateObjectiveViews } from "../../lib/cache";
import { formatShortDate, WORK_STATUS } from "../../lib/format";
import { useProject } from "../../lib/project";
import { useToast } from "../../lib/toast";
import { Avatar, Icon, WorkStatusSelect } from "../../lib/ui";
import { WorkItemDialog } from "./WorkItemDialog";

interface TaskTreeProps {
  objectiveId: number;
  nodes: WorkItemNode[];
  canCreate: boolean;
  canUpdate: boolean;
  isLoading?: boolean;
}

export function TaskTree({
  objectiveId,
  nodes,
  canCreate,
  canUpdate,
  isLoading = false,
}: TaskTreeProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { currentProject } = useProject();
  const projectId = currentProject?.id;
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [dialog, setDialog] = useState<
    | { mode: "create"; parentId: number | null; parentTitle: string | null }
    | { mode: "edit"; task: WorkItem }
    | null
  >(null);

  const updateStatus = useMutation({
    mutationFn: ({ item, status }: { item: WorkItem; status: WorkItemStatus }) => {
      if (!projectId) throw new Error(t("objectives.checkin.error.projectRequired"));
      return workItemsApi.update(projectId, item.id, { status });
    },
    onSuccess: async () => {
      if (projectId) await invalidateObjectiveViews(queryClient, projectId, objectiveId);
    },
    onError: (error) => {
      void toast.showToast(error instanceof ApiError ? error.message : t("work.tree.updateFailed"));
    },
  });

  function toggleCollapsed(id: number): void {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function changeStatus(item: WorkItem, status: WorkItemStatus): void {
    if (status === item.status) return;
    updateStatus.mutate({ item, status });
  }

  function toggleDone(item: WorkItem): void {
    changeStatus(item, item.status === "done" ? "todo" : "done");
  }

  function statusCheck(item: WorkItem, disabled: boolean) {
    const isDoing = item.status === "doing";
    const isCancelled = item.status === "cancelled";
    const visual = isDoing ? "doing" : item.status === "done" ? "done" : "todo";
    const indicator = (
      <>
        {item.status === "done" && <Icon name="check" />}
        {isDoing && (
          <span style={{ width: 6, height: 6, borderRadius: "50%", background: "currentColor" }} />
        )}
        {isCancelled && <Icon name="minus" />}
      </>
    );
    if (!canUpdate) {
      return (
        <span
          className={`task-check task-check--${visual}`}
          role="img"
          aria-label={WORK_STATUS[item.status].label}
        >
          {indicator}
        </span>
      );
    }
    return (
      <button
        type="button"
        className={`task-check task-check--${visual}`}
        disabled={disabled}
        aria-label={
          item.status === "done"
            ? t("work.tree.reopenTask", { title: item.title })
            : t("work.tree.completeTask", { title: item.title })
        }
        onClick={() => toggleDone(item)}
      >
        {indicator}
      </button>
    );
  }

  function meta(item: WorkItemNode, root: boolean, disabled: boolean) {
    const active = item.status === "todo" || item.status === "doing";
    const soon = active && item.dueAt !== null && item.dueAt < Date.now() + 2 * 86_400_000;
    return (
      <div className="task-meta">
        <span className="task-owner">
          <Avatar actor={item.owner} size="sm" />
          <span className="task-owner-name">{item.owner?.name ?? t("common.unassigned")}</span>
        </span>
        <span className={`task-due${item.status === "done" ? " is-done" : soon ? " is-soon" : ""}`}>
          {formatShortDate(item.dueAt)}
        </span>
        {root && item.children.length > 0 && (
          <span className="task-progress-text">
            {item.children.filter((child) => child.status === "done").length}/{item.children.length}
          </span>
        )}
        {canUpdate ? (
          <WorkStatusSelect
            value={item.status}
            onChange={(value) => changeStatus(item, value)}
            disabled={disabled}
          />
        ) : (
          <span className="task-status-text">{WORK_STATUS[item.status].label}</span>
        )}
      </div>
    );
  }

  function row(item: WorkItemNode, root: boolean, disabled: boolean) {
    const hasChildren = item.children.length > 0;
    const isCollapsed = collapsed.has(item.id);
    const classes = [
      "task-row",
      root ? "task-row--root" : "task-row--child",
      item.status === "done" ? "task-row--done" : "",
      item.status === "doing" ? "task-row--doing" : "",
      item.status === "cancelled" ? "task-row--cancelled" : "",
    ]
      .filter(Boolean)
      .join(" ");

    return (
      <div key={item.id} className="task-block">
        <div className={classes}>
          {hasChildren ? (
            <button
              type="button"
              className={`task-caret${isCollapsed ? "" : " is-open"}`}
              aria-label={isCollapsed ? t("work.tree.expand") : t("work.tree.collapse")}
              onClick={() => toggleCollapsed(item.id)}
            >
              <Icon name="chevron-right" />
            </button>
          ) : (
            <span className="task-caret is-placeholder" />
          )}
          {statusCheck(item, disabled)}
          {canUpdate ? (
            <button
              type="button"
              className="task-title-button task-title"
              title={item.title}
              onClick={() => setDialog({ mode: "edit", task: item })}
            >
              {item.title}
            </button>
          ) : (
            <span className="task-title" title={item.title}>
              {item.title}
            </span>
          )}
          {meta(item, root, disabled)}
        </div>
        {hasChildren && !isCollapsed && (
          <div className="task-children">
            {item.children.map((child) => row(child, false, disabled))}
            {canCreate && addSubtaskRow(item)}
          </div>
        )}
        {!hasChildren && canCreate && <div className="task-children">{addSubtaskRow(item)}</div>}
      </div>
    );
  }

  function addSubtaskRow(item: WorkItemNode) {
    return (
      <button
        type="button"
        className="task-add-row task-add-row--child"
        onClick={() => setDialog({ mode: "create", parentId: item.id, parentTitle: item.title })}
      >
        <Icon name="plus" /> {t("work.tree.addSubtask")}
      </button>
    );
  }

  const disabled = !canUpdate || updateStatus.isPending;

  return (
    <>
      <div className="task-tree">
        {isLoading && nodes.length === 0 && (
          <div className="task-loading-row">{t("work.tree.loading")}</div>
        )}
        {!isLoading && nodes.length === 0 && (
          <div className="task-empty">{t("work.tree.empty")}</div>
        )}
        {nodes.map((node) => row(node, true, disabled))}
      </div>
      {canCreate && (
        <button
          type="button"
          className="task-add-row"
          onClick={() => setDialog({ mode: "create", parentId: null, parentTitle: null })}
        >
          <Icon name="plus" /> {t("work.tree.addTask")}
        </button>
      )}
      {dialog?.mode === "create" && canCreate && (
        <WorkItemDialog
          objectiveId={objectiveId}
          parentId={dialog.parentId}
          parentTitle={dialog.parentTitle}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.mode === "edit" && canUpdate && (
        <WorkItemDialog
          objectiveId={objectiveId}
          existing={dialog.task}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}
