import type { QueryClient } from "@tanstack/react-query";

/** Shared invalidation rules for the new Objective/WorkItem/CheckIn model. */
export function invalidateObjectiveViews(
  queryClient: QueryClient,
  projectId: string | undefined,
  objectiveId: number,
): void {
  if (projectId) {
    void queryClient.invalidateQueries({ queryKey: ["objectives", projectId] });
    void queryClient.invalidateQueries({ queryKey: ["objective", objectiveId, projectId] });
    void queryClient.invalidateQueries({ queryKey: ["objective-work-items", objectiveId, projectId] });
    void queryClient.invalidateQueries({ queryKey: ["objective-check-ins", objectiveId, projectId] });
    void queryClient.invalidateQueries({ queryKey: ["objective-activity", objectiveId, projectId] });
  }
  void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  void queryClient.invalidateQueries({ queryKey: ["calendar"] });
  void queryClient.invalidateQueries({ queryKey: ["reminders"] });
}

export function invalidateWorkItems(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: ["work-items"] });
  void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  void queryClient.invalidateQueries({ queryKey: ["calendar"] });
  void queryClient.invalidateQueries({ queryKey: ["reminders"] });
}

/** The calendar, the reminder bell and today's rail all derive from the same task data. */
export function invalidateCalendarViews(queryClient: QueryClient, projectId?: string): void {
  void queryClient.invalidateQueries({ queryKey: ["calendar", projectId] });
  void queryClient.invalidateQueries({ queryKey: ["reminders", projectId] });
  void queryClient.invalidateQueries({ queryKey: ["work-items", projectId] });
  void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
}
