import type { Edge, Node } from "@xyflow/react";
import type { ObjectiveStatus, WorkItemNode } from "@pdca/shared";
import { WORK_BOARD, focusedLayout, layoutBoard, visibleChildren } from "./workBoard";

export interface BoardGraphInput {
  width: number;
  compact: boolean;
  hideDone: boolean;
  doneShown: Set<number>;
  collapsed: Set<number>;
  expanded: Set<number>;
  focusId: number | null;
  canCreate: boolean;
  canUpdate: boolean;
  objective: { title: string; status: ObjectiveStatus; done: number; total: number };
}

export interface BoardGraph {
  nodes: Node[];
  edges: Edge[];
  /** 每列当前铺出来的子任务 id（拖动排序用）。 */
  visible: Record<number, number[]>;
  height: number;
  contentW: number;
}

const STAGE_TOP = 124;
const STAGE_H = 56;
const ROOT_W = 340;
const ROW_H = 26;
const GHOST_H = 32;

/** 数据 → React Flow 的节点与边：目标 → 阶段 → 子任务，竖向列布局。 */
export function buildBoardGraph(stages: WorkItemNode[], input: BoardGraphInput): BoardGraph {
  const {
    width,
    compact,
    hideDone,
    doneShown,
    collapsed,
    expanded,
    focusId,
    canCreate,
    canUpdate,
  } = input;
  const focusStage =
    focusId != null ? (stages.find((stage) => stage.id === focusId) ?? null) : null;
  const lanes = focusStage ? [focusStage] : stages;
  const layout = focusStage ? focusedLayout(width) : layoutBoard(width, stages.length);
  const taskH = compact ? 46 : 58;

  const nodes: Node[] = [];
  const edges: Edge[] = [];
  const visible: Record<number, number[]> = {};
  const laneTop = focusStage ? 8 : STAGE_TOP;
  let bottom = laneTop;

  if (!focusStage && stages.length > 0) {
    nodes.push({
      id: "objective",
      type: "objective",
      position: { x: layout.contentW / 2 - ROOT_W / 2, y: WORK_BOARD.rootTop },
      style: { width: ROOT_W },
      data: input.objective,
      draggable: false,
      selectable: false,
    });
  }

  for (const stage of lanes) {
    const laneIndex = stages.findIndex((item) => item.id === stage.id);
    const x = focusStage ? WORK_BOARD.pad : layout.centers[laneIndex]! - layout.colW / 2;
    const total = stage.children.length;
    const done = stage.children.filter((child) => child.status === "done").length;
    let cursor = laneTop;

    if (total === 0) {
      // 叶子阶段：任务卡本身就是列头
      nodes.push({
        id: `task:${stage.id}`,
        type: "task",
        position: { x, y: cursor },
        style: { width: layout.colW },
        data: { taskId: stage.id, leaf: true },
        draggable: false,
        selectable: false,
      });
      if (!focusStage) {
        edges.push({
          id: `e-objective-${stage.id}`,
          source: "objective",
          target: `task:${stage.id}`,
          targetHandle: "top",
        });
      }
      cursor += taskH + 8;
    } else {
      nodes.push({
        id: `stage:${stage.id}`,
        type: "stage",
        position: { x, y: cursor },
        style: { width: layout.colW },
        data: { stageId: stage.id, index: laneIndex },
        draggable: false,
        selectable: false,
      });
      if (!focusStage) {
        edges.push({
          id: `e-objective-${stage.id}`,
          source: "objective",
          target: `stage:${stage.id}`,
        });
      }
      cursor += STAGE_H + 18;

      if (!collapsed.has(stage.id)) {
        const filtered = visibleChildren(stage.children, hideDone && !doneShown.has(stage.id));
        const folded =
          !focusStage && filtered.length > WORK_BOARD.foldAt && !expanded.has(stage.id);
        const shown = folded ? filtered.slice(0, WORK_BOARD.foldShow) : filtered;
        const hiddenCount = filtered.length - shown.length;
        visible[stage.id] = shown.map((child) => child.id);

        for (const child of shown) {
          nodes.push({
            id: `task:${child.id}`,
            type: "task",
            position: { x, y: cursor },
            style: { width: layout.colW },
            data: { taskId: child.id, leaf: false },
            draggable: canUpdate,
            selectable: false,
          });
          if (!focusStage) {
            edges.push({
              id: `e-${stage.id}-${child.id}`,
              source: `stage:${stage.id}`,
              target: `task:${child.id}`,
              targetHandle: "left",
            });
          }
          cursor += taskH + 8;
        }

        if (hiddenCount > 0) {
          nodes.push({
            id: `action:more:${stage.id}`,
            type: "action",
            position: { x, y: cursor },
            style: { width: layout.colW },
            data: { stageId: stage.id, kind: "more", count: hiddenCount },
            draggable: false,
            selectable: false,
          });
          cursor += ROW_H + 8;
        }
        if (hideDone && done > 0) {
          nodes.push({
            id: `action:done:${stage.id}`,
            type: "action",
            position: { x, y: cursor },
            style: { width: layout.colW },
            data: { stageId: stage.id, kind: "done", count: done },
            draggable: false,
            selectable: false,
          });
          cursor += ROW_H + 8;
        }
      }
    }

    if (canCreate && !collapsed.has(stage.id)) {
      nodes.push({
        id: `action:ghost:${stage.id}`,
        type: "action",
        position: { x, y: cursor },
        style: { width: layout.colW },
        data: { stageId: stage.id, kind: "ghost" },
        draggable: false,
        selectable: false,
      });
      cursor += GHOST_H + 8;
    }

    bottom = Math.max(bottom, cursor);
  }

  return { nodes, edges, visible, height: Math.max(0, bottom - 8), contentW: layout.contentW };
}
