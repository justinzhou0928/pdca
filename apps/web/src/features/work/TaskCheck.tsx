import { useTranslation } from "react-i18next";
import type { WorkItem } from "@pdca/shared";
import { WORK_STATUS } from "../../lib/format";
import { Icon } from "../../lib/ui";

interface TaskCheckProps {
  item: WorkItem;
  canUpdate: boolean;
  disabled?: boolean;
  onToggle: (item: WorkItem) => void;
}

/** 任务勾选：完成 ↔ 待开始。白板与清单（TaskTree）共用同一个外观和 aria-label。 */
export function TaskCheck({ item, canUpdate, disabled = false, onToggle }: TaskCheckProps) {
  const { t } = useTranslation();
  const isDoing = item.status === "doing";
  const visual = isDoing ? "doing" : item.status === "done" ? "done" : "todo";
  const indicator = (
    <>
      {item.status === "done" && <Icon name="check" />}
      {isDoing && (
        <span style={{ width: 6, height: 6, borderRadius: "50%", background: "currentColor" }} />
      )}
      {item.status === "cancelled" && <Icon name="minus" />}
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
      onClick={() => onToggle(item)}
    >
      {indicator}
    </button>
  );
}
