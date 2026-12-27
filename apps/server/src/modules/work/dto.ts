import type { Actor, WorkItem, WorkItemNode } from "@pdca/shared";
import type { workItems } from "./schema.js";

export type WorkItemRow = typeof workItems.$inferSelect;

export function toWorkItem(row: WorkItemRow, owner: Actor | null): WorkItem {
  return {
    id: row.id,
    objectiveId: row.objectiveId,
    parentId: row.parentId,
    title: row.title,
    description: row.description,
    status: row.status,
    ownerId: row.ownerId,
    owner,
    dueAt: row.dueAt?.getTime() ?? null,
    allDay: row.allDay,
    reminderOffsetsMinutes: row.reminderOffsetsMinutes ?? [],
    recurrenceSeriesId: row.recurrenceSeriesId,
    occurrenceAt: row.occurrenceAt?.getTime() ?? null,
    position: row.position,
    originCheckInId: row.originCheckInId,
    completedAt: row.completedAt?.getTime() ?? null,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt.getTime(),
    updatedAt: row.updatedAt.getTime(),
  };
}

/** Build arbitrary-depth WorkItem trees from a flat, position-sorted list. */
export function buildWorkItemTree(items: WorkItem[]): WorkItemNode[] {
  const nodes = new Map<number, WorkItemNode>();
  for (const item of items) nodes.set(item.id, { ...item, children: [] });

  const roots: WorkItemNode[] = [];
  const sorted = [...items].sort((a, b) => a.position - b.position || a.id - b.id);
  for (const item of sorted) {
    const node = nodes.get(item.id)!;
    if (item.parentId === null) {
      roots.push(node);
      continue;
    }
    const parent = nodes.get(item.parentId);
    if (parent) parent.children.push(node);
  }
  for (const node of nodes.values()) {
    node.children.sort((a, b) => a.position - b.position || a.id - b.id);
  }
  return roots;
}
