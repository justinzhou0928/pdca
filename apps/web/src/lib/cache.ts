import type { QueryClient } from "@tanstack/react-query";

/**
 * 缓存失效口径集中在一处。新增页面时不必猜该失效哪些 key，
 * 也就不会出现「某个页面改了数据、另一个页面不动」。
 */
export function invalidateItemViews(queryClient: QueryClient, itemId?: number): void {
  if (itemId !== undefined) {
    void queryClient.invalidateQueries({ queryKey: ["item", itemId] });
  }
  void queryClient.invalidateQueries({ queryKey: ["items"] });
  void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
}

export function invalidateActionViews(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: ["actions"] });
  void queryClient.invalidateQueries({ queryKey: ["items"] });
  void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
}

/** 方案树写操作：树本身 + 事项详情（自动日志）+ 列表进度徽标一起刷新。 */
export function invalidatePlanViews(queryClient: QueryClient, itemId: number): void {
  void queryClient.invalidateQueries({ queryKey: ["plan-tree", itemId] });
  invalidateItemViews(queryClient, itemId);
}