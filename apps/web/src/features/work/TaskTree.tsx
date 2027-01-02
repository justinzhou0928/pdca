import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { WorkItem, WorkItemNode } from "@pdca/shared";
import { formatShortDate, WORK_STATUS } from "../../lib/format";
import { Avatar, Icon, WorkStatusSelect } from "../../lib/ui";
import { TaskCheck } from "./TaskCheck";
import { useWorkStatus } from "./useWorkStatus";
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
  const statusCtl = useWorkStatus(objectiveId, canUpdate);
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [dialog, setDialog] = useState<
    | { mode: "create"; parentId: number | null; parentTitle: string | null }
    | { mode: "edit"; task: WorkItem }
    | null
  >(null);

  function toggleCollapsed(id: number): void {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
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
            onChange={(value) => statusCtl.changeStatus(item, value)}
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
          <TaskCheck
            item={item}
            canUpdate={canUpdate}
            disabled={disabled}
            onToggle={statusCtl.toggleDone}
          />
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

  const disabled = statusCtl.disabled;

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
