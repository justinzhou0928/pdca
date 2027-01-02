import { createContext, useContext } from "react";
import type { WorkItem, WorkItemNode } from "@pdca/shared";

export interface WorkBoardActions {
  toggleCollapse: (id: number) => void;
  toggleDoneGroup: (id: number) => void;
  expandMore: (id: number) => void;
  focus: (id: number) => void;
  toggleDone: (item: WorkItem) => void;
  openItem: (item: WorkItem) => void;
  addSubtask: (stage: WorkItemNode) => void;
}

export interface WorkBoardContextValue {
  byId: Map<number, WorkItemNode>;
  actions: WorkBoardActions;
  canUpdate: boolean;
  disabled: boolean;
  hideDone: boolean;
  doneShown: Set<number>;
  collapsed: Set<number>;
}

export const WorkBoardContext = createContext<WorkBoardContextValue | null>(null);

export function useWorkBoard(): WorkBoardContextValue {
  const value = useContext(WorkBoardContext);
  if (!value) throw new Error("WorkBoardContext is missing");
  return value;
}
