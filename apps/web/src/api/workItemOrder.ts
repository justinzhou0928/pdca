import type { ReorderWorkItemsInput } from "@pdca/shared";
import { request } from "./client";

/** 同层任务重排：orderedIds 必须覆盖这一层的全部任务（服务端校验）。 */
export function reorderWorkItems(projectId: string, input: ReorderWorkItemsInput): Promise<void> {
  return request<void>(
    "/work-items/reorder",
    { method: "POST", body: JSON.stringify(input) },
    { projectId },
  );
}
