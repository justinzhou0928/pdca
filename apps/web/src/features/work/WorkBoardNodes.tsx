import { Handle, Position, type NodeProps } from "@xyflow/react";
import { useTranslation } from "react-i18next";
import type { ObjectiveStatus } from "@pdca/shared";
import { formatShortDate } from "../../lib/format";
import { Icon, ProgressBar, StatusPill } from "../../lib/ui";
import { TaskCheck } from "./TaskCheck";
import { useWorkBoard } from "./WorkBoardContext";

const HANDLE = "work-board__handle";

export function ObjectiveNode({ data }: NodeProps) {
  const { title, status, done, total } = data as {
    title: string;
    status: ObjectiveStatus;
    done: number;
    total: number;
  };
  const { t } = useTranslation();
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div className="work-board__root">
      <div className="work-board__root-top">
        <span className="work-board__root-icon">
          <Icon name="target" />
        </span>
        <b title={title}>{title}</b>
      </div>
      <div className="work-board__root-meta">
        <StatusPill status={status} />
        <ProgressBar value={percent} />
        <span className="work-board__root-num">
          {t("objectives.detail.taskProgress", { done, total })}
        </span>
      </div>
      <Handle type="source" position={Position.Bottom} className={HANDLE} />
    </div>
  );
}

export function StageNode({ data }: NodeProps) {
  const { stageId, index } = data as { stageId: number; index: number };
  const board = useWorkBoard();
  const { t } = useTranslation();
  const stage = board.byId.get(stageId);
  if (!stage) return null;
  const total = stage.children.length;
  const done = stage.children.filter((child) => child.status === "done").length;
  const allDone = total > 0 && done === total;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  const collapsed = board.collapsed.has(stageId);
  return (
    <div className="work-board__stage">
      <Handle type="target" position={Position.Top} className={HANDLE} />
      <TaskCheck
        item={stage}
        canUpdate={board.canUpdate}
        disabled={board.disabled}
        onToggle={board.actions.toggleDone}
      />
      <button
        type="button"
        className={`work-board__num${collapsed ? "" : " is-open"}`}
        aria-expanded={!collapsed}
        aria-label={
          collapsed
            ? t("work.board.expandStage", { title: stage.title })
            : t("work.board.collapseStage", { title: stage.title })
        }
        onClick={() => board.actions.toggleCollapse(stageId)}
      >
        {String(index + 1).padStart(2, "0")}
        <Icon name="chevron-down" />
      </button>
      <button
        type="button"
        className="work-board__stage-name"
        title={stage.title}
        onClick={() => board.actions.focus(stageId)}
      >
        {stage.title}
      </button>
      <span className={`work-board__count${allDone ? " is-done" : ""}`}>
        {allDone && <Icon name="check" />}
        {done}/{total}
      </span>
      <span className="work-board__progress">
        <i style={{ width: `${percent}%` }} />
      </span>
      <Handle type="source" position={Position.Bottom} className={HANDLE} />
    </div>
  );
}

export function TaskNode({ data }: NodeProps) {
  const { taskId, leaf } = data as { taskId: number; leaf?: boolean };
  const board = useWorkBoard();
  const item = board.byId.get(taskId);
  if (!item) return null;
  const visual = item.status === "doing" ? "doing" : item.status === "done" ? "done" : "todo";
  const overdue = item.status !== "done" && item.dueAt != null && item.dueAt < Date.now();
  const classes = [
    "work-board__node",
    `work-board__node--${visual}`,
    item.status === "cancelled" ? "is-cancelled" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={classes}>
      {leaf && <Handle type="target" position={Position.Top} id="top" className={HANDLE} />}
      <Handle type="target" position={Position.Left} id="left" className={HANDLE} />
      <TaskCheck
        item={item}
        canUpdate={board.canUpdate}
        disabled={board.disabled}
        onToggle={board.actions.toggleDone}
      />
      {board.canUpdate ? (
        <button
          type="button"
          className="work-board__node-title"
          title={item.title}
          onClick={() => board.actions.openItem(item)}
        >
          {item.title}
        </button>
      ) : (
        <span className="work-board__node-title" title={item.title}>
          {item.title}
        </span>
      )}
      {item.dueAt != null && (
        <span className={`work-board__node-due${overdue ? " is-over" : ""}`}>
          {formatShortDate(item.dueAt)}
        </span>
      )}
    </div>
  );
}

export function ActionNode({ data }: NodeProps) {
  const {
    stageId,
    kind,
    count = 0,
  } = data as {
    stageId: number;
    kind: "more" | "done" | "ghost";
    count?: number;
  };
  const board = useWorkBoard();
  const { t } = useTranslation();
  if (kind === "more") {
    return (
      <button
        type="button"
        className="work-board__more"
        onClick={() => board.actions.expandMore(stageId)}
      >
        <Icon name="plus" /> {t("work.board.more", { count })}
      </button>
    );
  }
  if (kind === "done") {
    const showDone = board.doneShown.has(stageId);
    return (
      <button
        type="button"
        className="work-board__done-group"
        aria-pressed={showDone}
        onClick={() => board.actions.toggleDoneGroup(stageId)}
      >
        <Icon name={showDone ? "chevron-down" : "chevron-right"} />
        {showDone ? t("work.board.hideDoneGroup", { count }) : t("work.board.doneGroup", { count })}
      </button>
    );
  }
  const stage = board.byId.get(stageId);
  if (!stage) return null;
  return (
    <button
      type="button"
      className="work-board__ghost"
      onClick={() => board.actions.addSubtask(stage)}
    >
      <Icon name="plus" /> {t("work.tree.addSubtask")}
    </button>
  );
}

export const workBoardNodeTypes = {
  objective: ObjectiveNode,
  stage: StageNode,
  task: TaskNode,
  action: ActionNode,
};
