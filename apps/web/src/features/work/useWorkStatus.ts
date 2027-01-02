import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { WorkItem, WorkItemStatus } from "@pdca/shared";
import { ApiError, workItemsApi } from "../../api/client";
import { invalidateObjectiveViews } from "../../lib/cache";
import { useProject } from "../../lib/project";
import { useToast } from "../../lib/toast";

/** 任务状态变更（勾选完成 / 状态下拉），白板与清单共用。 */
export function useWorkStatus(objectiveId: number, canUpdate: boolean) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { currentProject } = useProject();
  const projectId = currentProject?.id;

  const mutation = useMutation({
    mutationFn: ({ item, status }: { item: WorkItem; status: WorkItemStatus }) => {
      if (!projectId) throw new Error(t("objectives.checkin.error.projectRequired"));
      return workItemsApi.update(projectId, item.id, { status });
    },
    onSuccess: async () => {
      if (projectId) await invalidateObjectiveViews(queryClient, projectId, objectiveId);
    },
    onError: (error) => {
      void toast.showToast(error instanceof ApiError ? error.message : t("work.tree.updateFailed"));
    },
  });

  function changeStatus(item: WorkItem, status: WorkItemStatus): void {
    if (status === item.status) return;
    mutation.mutate({ item, status });
  }

  return {
    disabled: !canUpdate || mutation.isPending,
    changeStatus,
    toggleDone(item: WorkItem): void {
      changeStatus(item, item.status === "done" ? "todo" : "done");
    },
  };
}
