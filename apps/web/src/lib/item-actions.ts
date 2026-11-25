import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "../api/client";
import { invalidateItemViews } from "./cache";

interface Options {
  itemId: number;
  /** 由页面决定错误落到哪里，通常是页面顶部的提示行。 */
  onError: (message: string | null) => void;
}

/**
 * 事项的三个状态动作共用一套缓存失效与错误处理。
 * 页面只关心按钮状态，不必重复写三遍 onSuccess/onError。
 */
export function useItemActions({ itemId, onError }: Options) {
  const queryClient = useQueryClient();

  const shared = {
    onSuccess: () => {
      onError(null);
      invalidateItemViews(queryClient, itemId);
    },
    onError: (error: unknown) => {
      onError(error instanceof ApiError ? error.message : "操作失败");
    },
  };

  return {
    start: useMutation({ mutationFn: () => api.startItem(itemId), ...shared }),
    archive: useMutation({ mutationFn: () => api.archiveItem(itemId), ...shared }),
    restore: useMutation({ mutationFn: () => api.restoreItem(itemId), ...shared }),
  };
}
