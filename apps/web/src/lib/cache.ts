import type { QueryClient } from "@tanstack/react-query";

const PROJECT_QUERY_ROOTS = new Set([
  "objectives",
  "objective",
  "objective-work-items",
  "objective-check-ins",
  "objective-activity",
  "work-items",
  "dashboard",
  "calendar",
  "reminders",
  "project-detail",
]);

/** 只识别项目作用域缓存，保留 projects 与 admin 等跨项目全局数据。 */
export function isProjectScopedQueryKey(queryKey: readonly unknown[]): boolean {
  const root = queryKey[0];
  return typeof root === "string" && PROJECT_QUERY_ROOTS.has(root);
}

export function removeProjectScopedQueries(queryClient: QueryClient): void {
  queryClient.removeQueries({
    predicate: (query) => isProjectScopedQueryKey(query.queryKey),
  });
}

/** 任务状态、检查与后续任务变化后，统一失效所有受项目数据影响的视图。 */
export async function invalidateProjectViews(
  queryClient: QueryClient,
  projectId: string,
): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["objectives", projectId] }),
    queryClient.invalidateQueries({ queryKey: ["work-items", projectId] }),
    queryClient.invalidateQueries({ queryKey: ["calendar", projectId] }),
    queryClient.invalidateQueries({ queryKey: ["reminders", projectId] }),
    queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
  ]);
}

/** 目标详情页的读取键额外包含 objectiveId，需要和目标集合一起失效。 */
export async function invalidateObjectiveViews(
  queryClient: QueryClient,
  projectId: string,
  objectiveId: number,
): Promise<void> {
  await Promise.all([
    invalidateProjectViews(queryClient, projectId),
    queryClient.invalidateQueries({ queryKey: ["objective", objectiveId, projectId] }),
    queryClient.invalidateQueries({
      queryKey: ["objective-work-items", objectiveId, projectId],
    }),
    queryClient.invalidateQueries({
      queryKey: ["objective-check-ins", objectiveId, projectId],
    }),
    queryClient.invalidateQueries({
      queryKey: ["objective-activity", objectiveId, projectId],
    }),
  ]);
}

/** 日历、提醒铃铛与今日侧栏都由同一批任务数据派生。 */
export async function invalidateCalendarViews(
  queryClient: QueryClient,
  projectId: string,
): Promise<void> {
  await invalidateProjectViews(queryClient, projectId);
}
