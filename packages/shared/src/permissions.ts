import type { ProjectRole } from "./types.js";

export type Capability =
  | "project:update"
  | "project:members:manage"
  | "objective:create"
  | "objective:update"
  | "objective:checkin"
  | "objective:reopen"
  | "objective:comment"
  | "work_item:create"
  | "work_item:update"
  | "work_item:delete"
  | "work_item:reorder"
  | "work_item:worklog";

/** Single source of truth for role → capability. The server enforces it; the web uses it for UI. */
export const ROLE_CAPABILITIES: Record<ProjectRole, readonly Capability[]> = {
  owner: [
    "project:update",
    "project:members:manage",
    "objective:create",
    "objective:update",
    "objective:checkin",
    "objective:reopen",
    "objective:comment",
    "work_item:create",
    "work_item:update",
    "work_item:delete",
    "work_item:reorder",
    "work_item:worklog",
  ],
  editor: [
    "objective:create",
    "objective:update",
    "objective:checkin",
    "objective:reopen",
    "objective:comment",
    "work_item:create",
    "work_item:update",
    "work_item:delete",
    "work_item:reorder",
    "work_item:worklog",
  ],
  viewer: [],
};

export function capabilitiesForRole(role: ProjectRole): readonly Capability[] {
  return ROLE_CAPABILITIES[role] ?? [];
}

export function can(role: ProjectRole, capability: Capability): boolean {
  return capabilitiesForRole(role).includes(capability);
}

export const ROLE_LABELS: Record<ProjectRole, string> = {
  owner: "所有者",
  editor: "可编辑",
  viewer: "仅查看",
};
