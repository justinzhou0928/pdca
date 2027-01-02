import { Fragment, useState } from "react";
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

/** 整棵树是不是同一个负责人：是的话行内不再重复，页头已经写着。 */
function hasSingleOwner(nodes: WorkItemNode[]): boolean {
  let ownerId: string | null | undefined;
  let mixed = false;

  function walk(list: WorkItemNode[]): void {
    for (const item of list) {
      const id = item.owner?.id ?? null;
      if (ownerId === undefined) ownerId = id;
      else if (ownerId !== id) mixed = true;
      walk(item.children);
    }
  }

  walk(nodes);
  return !mixed && ownerId !== undefined;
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
  const showOwner = !hasSingleOwner(nodes);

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
    const hasChildren = item.children.length > 0;
    return (
      <div className="task-meta">
        {root && hasChildren && (
          <span className="task-progress-text">
            {item.children.filter((child) => child.status === "done").length}/{item.children.length}
          </span>
        )}
        {item.dueAt !== null && (
          <span
            className={`task-due${item.status === "done" ? " is-done" : soon ? " is-soon" : ""}`}
          >
            {formatShortDate(item.dueAt)}
          </span>
        )}
        {showOwner && (
          <span className="task-owner">
            <Avatar actor={item.owner} size="sm" />
            <span className="task-owner-name">{item.owner?.name ?? t("common.unassigned")}</span>
          </span>
        )}
        {canUpdate ? (
          <WorkStatusSelect
            value={item.status}
            onChange={(value) => statusCtl.changeStatus(item, value)}
            disabled={disabled}
          />
        ) : item.status !== "done" ? (
          <span className="task-status-text">{WORK_STATUS[item.status].label}</span>
        ) : null}
      </div>
    );
  }

  function row(item: WorkItemNode, root: boolean, disabled: boolean) {
    const hasChildren = item.children.length > 0;
    const isCollapsed = collapsed.has(item.id);
    const classes = [
      "task-block",
      "task-row",
      root ? "task-row--root" : "task-row--child",
      item.status === "done" ? "task-row--done" : "",
      item.status === "doing" ? "task-row--doing" : "",
      item.status === "cancelled" ? "task-row--cancelled" : "",
    ]
      .filter(Boolean)
      .join(" ");

    return (
      <Fragment key={item.id}>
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
          {canCreate && (
            <button
              type="button"
              className="task-add-inline"
              aria-label={t("work.tree.addSubtask")}
              onClick={() =>
                setDialog({ mode: "create", parentId: item.id, parentTitle: item.title })
              }
            >
              <Icon name="plus" />
            </button>
          )}
        </div>
        {hasChildren && !isCollapsed && (
          <div className="task-children">
            {item.children.map((child) => row(child, false, disabled))}
          </div>
        )}
      </Fragment>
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
