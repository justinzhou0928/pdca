import { useTranslation } from "react-i18next";
import type { WorkItemNode } from "@pdca/shared";
import { Icon } from "../../lib/ui";

interface WorkBoardBarProps {
  stages: WorkItemNode[];
  focusStageId: number | null;
  hideDoneVisible: boolean;
  hideDone: boolean;
  done: number;
  allCollapsed: boolean;
  canCreate: boolean;
  onBack: () => void;
  onChip: (id: number) => void;
  onToggleHideDone: () => void;
  onToggleAll: () => void;
  onAddTask: () => void;
}

/** 白板工具栏：阶段索引 chips（>4 阶段时）、隐藏已完成、全部折叠、添加任务。 */
export function WorkBoardBar({
  stages,
  focusStageId,
  hideDoneVisible,
  hideDone,
  done,
  allCollapsed,
  canCreate,
  onBack,
  onChip,
  onToggleHideDone,
  onToggleAll,
  onAddTask,
}: WorkBoardBarProps) {
  const { t } = useTranslation();
  return (
    <div className="work-board__bar">
      {focusStageId != null && (
        <button type="button" className="work-board__toggle" onClick={onBack}>
          <Icon name="arrow-left" /> {t("work.board.back")}
        </button>
      )}
      {stages.length > 4 && (
        <div className="work-board__chips">
          {stages.map((stage, index) => {
            const open = stage.children.filter((child) => child.status !== "done").length;
            return (
              <button
                key={stage.id}
                type="button"
                className={`work-board__chip${focusStageId === stage.id ? " is-active" : ""}`}
                onClick={() => onChip(stage.id)}
              >
                <span className="work-board__chip-no">{String(index + 1).padStart(2, "0")}</span>
                <span className="work-board__chip-name">{stage.title}</span>
                {open > 0 && <span className="work-board__chip-rem">{open}</span>}
              </button>
            );
          })}
        </div>
      )}
      <div className="work-board__bar-right">
        {hideDoneVisible && (
          <button
            type="button"
            className="work-board__toggle"
            aria-pressed={hideDone}
            onClick={onToggleHideDone}
          >
            {t("work.board.hideDone")} <em>{done}</em>
          </button>
        )}
        {stages.length > 1 && (
          <button type="button" className="work-board__toggle" onClick={onToggleAll}>
            {allCollapsed ? t("work.board.expandAll") : t("work.board.collapseAll")}
          </button>
        )}
        {canCreate && (
          <button type="button" className="work-board__toggle" onClick={onAddTask}>
            <Icon name="plus" /> {t("work.tree.addTask")}
          </button>
        )}
      </div>
    </div>
  );
}
