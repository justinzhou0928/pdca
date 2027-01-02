import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Node,
  type NodeChangeset,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { ObjectiveStatus, WorkItem, WorkItemNode } from "@pdca/shared";
import { ApiError } from "../../api/client";
import { reorderWorkItems } from "../../api/workItemOrder";
import { invalidateObjectiveViews } from "../../lib/cache";
import { useProject } from "../../lib/project";
import { useToast } from "../../lib/toast";
import { Icon } from "../../lib/ui";
import { WorkItemDialog } from "./WorkItemDialog";
import { WorkBoardBar } from "./WorkBoardBar";
import {
  WorkBoardContext,
  type WorkBoardActions,
  type WorkBoardContextValue,
} from "./WorkBoardContext";
import { workBoardNodeTypes } from "./WorkBoardNodes";
import { useWorkStatus } from "./useWorkStatus";
import {
  WORK_BOARD,
  countDone,
  countItems,
  hasOpen,
  indexItems,
  isCompact,
  mergeReorderedIds,
  toggleIn,
} from "./workBoard";
import { buildBoardGraph } from "./workBoardGraph";

type DialogState =
  | { mode: "create"; parentId: number | null; parentTitle: string | null }
  | { mode: "edit"; task: WorkItem }
  | null;

interface WorkBoardProps {
  objectiveId: number;
  objectiveTitle: string;
  objectiveStatus: ObjectiveStatus;
  nodes: WorkItemNode[];
  canCreate: boolean;
  canUpdate: boolean;
  isLoading?: boolean;
}

/** 工作拆解的白板视图：React Flow 画布（节点/连线/缩放/拖拽），数据与规则在这里。 */
export function WorkBoard(props: WorkBoardProps) {
  return (
    <ReactFlowProvider>
      <WorkBoardCanvas {...props} />
    </ReactFlowProvider>
  );
}

function WorkBoardCanvas({
  objectiveId,
  objectiveTitle,
  objectiveStatus,
  nodes,
  canCreate,
  canUpdate,
  isLoading = false,
}: WorkBoardProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { currentProject } = useProject();
  const projectId = currentProject?.id;
  const { fitView } = useReactFlow();

  const stages = nodes;
  const total = useMemo(() => countItems(nodes), [nodes]);
  const done = useMemo(() => countDone(nodes), [nodes]);
  const byId = useMemo(() => indexItems(nodes), [nodes]);
  const compact = isCompact(total);

  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [doneShown, setDoneShown] = useState<Set<number>>(new Set());
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [focusId, setFocusId] = useState<number | null>(null);
  const [hideDonePref, setHideDonePref] = useState<boolean | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [dragPos, setDragPos] = useState<Record<string, { x: number; y: number }>>({});
  const flowRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const element = flowRef.current;
    if (!element) return;
    const measure = () => setWidth(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const hideDone = hideDonePref ?? (total > WORK_BOARD.compactAfter && hasOpen(nodes));
  const hideDoneVisible = total > WORK_BOARD.compactAfter && done > 0;
  const statusCtl = useWorkStatus(objectiveId, canUpdate);

  const reorder = useMutation({
    mutationFn: (input: { parentId: number; orderedIds: number[] }) => {
      if (!projectId) throw new Error(t("objectives.checkin.error.projectRequired"));
      return reorderWorkItems(projectId, { objectiveId, ...input });
    },
    onSuccess: async () => {
      if (projectId) await invalidateObjectiveViews(queryClient, projectId, objectiveId);
    },
    onError: (error) => {
      void toast.showToast(error instanceof ApiError ? error.message : t("work.tree.updateFailed"));
    },
  });

  const focusStage =
    focusId != null ? (stages.find((stage) => stage.id === focusId) ?? null) : null;
  const boardWidth = width || 1148;
  const graph = useMemo(
    () =>
      buildBoardGraph(stages, {
        width: boardWidth,
        compact,
        hideDone,
        doneShown,
        collapsed,
        expanded,
        focusId,
        canCreate,
        canUpdate,
        objective: { title: objectiveTitle, status: objectiveStatus, done, total },
      }),
    [
      stages,
      boardWidth,
      compact,
      hideDone,
      doneShown,
      collapsed,
      expanded,
      focusId,
      canCreate,
      canUpdate,
      objectiveTitle,
      objectiveStatus,
      done,
      total,
    ],
  );
  const rfNodes = useMemo(
    () =>
      graph.nodes.map((node) =>
        dragPos[node.id] ? { ...node, position: dragPos[node.id]! } : node,
      ),
    [graph, dragPos],
  );

  const focusNodeId = focusStage
    ? focusStage.children.length > 0
      ? `stage:${focusStage.id}`
      : `task:${focusStage.id}`
    : null;

  useEffect(() => {
    if (boardWidth <= 0) return;
    const padding = total > WORK_BOARD.compactAfter ? 0.02 : 0.04;
    if (focusNodeId) {
      void fitView({ nodes: [{ id: focusNodeId }], duration: 220, padding: 0.18, maxZoom: 1 });
    } else {
      void fitView({ duration: 220, padding });
    }
  }, [fitView, focusNodeId, boardWidth, total]);

  const actions: WorkBoardActions = {
    toggleCollapse: (id) => toggleIn(setCollapsed, id),
    toggleDoneGroup: (id) => toggleIn(setDoneShown, id),
    expandMore: (id) => setExpanded((previous) => new Set(previous).add(id)),
    focus: (id) => setFocusId(id),
    toggleDone: (item) => statusCtl.toggleDone(item),
    openItem: (item) => setDialog({ mode: "edit", task: item }),
    addSubtask: (stage) =>
      setDialog({ mode: "create", parentId: stage.id, parentTitle: stage.title }),
  };
  const board: WorkBoardContextValue = {
    byId,
    actions,
    canUpdate,
    disabled: statusCtl.disabled,
    hideDone,
    doneShown,
    collapsed,
  };

  function onNodesChange(changes: NodeChangeset): void {
    const positions = changes.getByType("position");
    if (positions.length === 0) return;
    setDragPos((previous) => {
      const next = { ...previous };
      for (const change of positions) {
        if (change.position) next[change.id] = change.position;
      }
      return next;
    });
  }

  function handleDrop(node: Node): void {
    const dragId = node.id.startsWith("task:") ? Number(node.id.slice(5)) : Number.NaN;
    const draggedY = dragPos[node.id]?.y ?? node.position.y;
    setDragPos((previous) => {
      if (!previous[node.id]) return previous;
      const next = { ...previous };
      delete next[node.id];
      return next;
    });
    if (!Number.isFinite(dragId)) return;
    const stage = stages.find((item) => item.children.some((child) => child.id === dragId));
    if (!stage) return;
    const original = graph.visible[stage.id] ?? [];
    if (original.length < 2) return;
    const yOf = (id: number): number =>
      id === dragId
        ? draggedY
        : (graph.nodes.find((item) => item.id === `task:${id}`)?.position.y ?? 0);
    const nextOrder = [...original].sort((a, b) => yOf(a) - yOf(b));
    if (nextOrder.every((id, index) => id === original[index])) return;
    const orderedIds = mergeReorderedIds(
      stage.children.map((child) => child.id),
      original,
      nextOrder,
    );
    reorder.mutate({ parentId: stage.id, orderedIds });
  }

  const allCollapsed =
    stages.length > 0 &&
    stages.every((stage) => stage.children.length === 0 || collapsed.has(stage.id));

  function toggleAllCollapsed(): void {
    setCollapsed(
      allCollapsed
        ? new Set()
        : new Set(stages.filter((stage) => stage.children.length > 0).map((stage) => stage.id)),
    );
  }

  function openCreate(parentId: number | null, parentTitle: string | null): void {
    setDialog({ mode: "create", parentId, parentTitle });
  }

  if (isLoading && stages.length === 0) {
    return <div className="task-loading-row">{t("work.tree.loading")}</div>;
  }
  if (stages.length === 0) {
    return (
      <>
        <div className="work-board work-board--empty">
          <div className="task-empty">{t("work.tree.empty")}</div>
          {canCreate && (
            <div className="work-board__empty-add">
              <button
                type="button"
                className="btn btn--small"
                onClick={() => setDialog({ mode: "create", parentId: null, parentTitle: null })}
              >
                <Icon name="plus" /> {t("work.tree.addTask")}
              </button>
            </div>
          )}
        </div>
        {dialog?.mode === "create" && canCreate && (
          <WorkItemDialog
            objectiveId={objectiveId}
            parentId={dialog.parentId}
            parentTitle={dialog.parentTitle}
            onClose={() => setDialog(null)}
          />
        )}
      </>
    );
  }

  const hasBar =
    focusStage != null || stages.length > 4 || stages.length > 1 || hideDoneVisible || canCreate;
  const viewHeight = Math.min(620, Math.max(300, graph.height + 24));

  return (
    <>
      <div className={`work-board${compact ? " work-board--compact" : ""}`}>
        {hasBar && (
          <WorkBoardBar
            stages={stages}
            focusStageId={focusStage?.id ?? null}
            hideDoneVisible={hideDoneVisible}
            hideDone={hideDone}
            done={done}
            allCollapsed={allCollapsed}
            canCreate={canCreate}
            onBack={() => setFocusId(null)}
            onChip={setFocusId}
            onToggleHideDone={() => setHideDonePref(!hideDone)}
            onToggleAll={toggleAllCollapsed}
            onAddTask={() => openCreate(null, null)}
          />
        )}

        <div className="work-board__flow" ref={flowRef} style={{ height: viewHeight }}>
          <WorkBoardContext.Provider value={board}>
            <ReactFlow
              nodes={rfNodes}
              edges={graph.edges}
              nodeTypes={workBoardNodeTypes}
              onNodesChange={onNodesChange}
              onNodeDragStop={(_event, node) => handleDrop(node)}
              fitView
              fitViewOptions={{ padding: 0.04 }}
              minZoom={0.35}
              maxZoom={1.8}
              nodesConnectable={false}
              elementsSelectable={false}
              zoomOnScroll={false}
              panOnScroll={false}
              preventScrolling={false}
              defaultEdgeOptions={{ style: { stroke: "#d2d8e7", strokeWidth: 1.6 } }}
            >
              <Background variant={BackgroundVariant.Dots} gap={18} size={1.1} color="#e2e7f2" />
              <Controls showInteractive={false} position="bottom-left" />
              {total > WORK_BOARD.compactAfter && (
                <MiniMap pannable zoomable position="bottom-right" />
              )}
            </ReactFlow>
          </WorkBoardContext.Provider>
        </div>
      </div>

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
