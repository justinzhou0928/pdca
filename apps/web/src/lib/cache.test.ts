import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import {
  invalidateObjectiveViews,
  invalidateProjectViews,
  isProjectScopedQueryKey,
  removeProjectScopedQueries,
} from "./cache";

describe("项目作用域缓存", () => {
  it("清理项目缓存时保留 projects 与 admin 全局缓存", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["projects"], [{ id: "p1" }]);
    queryClient.setQueryData(["admin", "projects"], [{ id: "p1" }]);
    queryClient.setQueryData(["objectives", "p1"], []);
    queryClient.setQueryData(["work-items", "p1"], []);
    queryClient.setQueryData(["calendar", "p1", 1, 2, "mine"], []);
    queryClient.setQueryData(["reminders", "p1"], { dueCount: 0, items: [] });

    removeProjectScopedQueries(queryClient);

    expect(queryClient.getQueryData(["projects"])).toEqual([{ id: "p1" }]);
    expect(queryClient.getQueryData(["admin", "projects"])).toEqual([{ id: "p1" }]);
    expect(queryClient.getQueryData(["objectives", "p1"])).toBeUndefined();
    expect(queryClient.getQueryData(["work-items", "p1"])).toBeUndefined();
    expect(queryClient.getQueryData(["calendar", "p1", 1, 2, "mine"])).toBeUndefined();
    expect(queryClient.getQueryData(["reminders", "p1"])).toBeUndefined();
  });

  it("键分类不把全局查询误判为项目作用域", () => {
    expect(isProjectScopedQueryKey(["projects"])).toBe(false);
    expect(isProjectScopedQueryKey(["admin", "users"])).toBe(false);
    expect(isProjectScopedQueryKey(["work-items", "p1"])).toBe(true);
    expect(isProjectScopedQueryKey(["admin"])).toBe(false);
  });

  it("项目视图失效包含 work-items、calendar、reminders 与 dashboard", async () => {
    const queryClient = new QueryClient();
    const spy = vi.spyOn(queryClient, "invalidateQueries");
    await invalidateProjectViews(queryClient, "p1");
    expect(spy).toHaveBeenCalledWith({ queryKey: ["objectives", "p1"] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ["work-items", "p1"] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ["calendar", "p1"] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ["reminders", "p1"] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ["dashboard"] });
  });

  it("目标检查/状态变更同时失效目标详情与项目工作视图", async () => {
    const queryClient = new QueryClient();
    const spy = vi.spyOn(queryClient, "invalidateQueries");
    await invalidateObjectiveViews(queryClient, "p1", 12);
    expect(spy).toHaveBeenCalledWith({ queryKey: ["objective", 12, "p1"] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ["objective-work-items", 12, "p1"] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ["objective-activity", 12, "p1"] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ["work-items", "p1"] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ["calendar", "p1"] });
  });
});
