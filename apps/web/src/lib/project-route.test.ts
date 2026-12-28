import { describe, expect, it } from "vitest";
import { isProjectIndependentRoute, safeProjectRouteAfterSwitch } from "./project-route";

describe("项目切换路由与独立路由", () => {
  it("旧目标详情切换到安全列表路由，其他路径保持不动", () => {
    expect(safeProjectRouteAfterSwitch("/objectives/42")).toBe("/objectives");
    expect(safeProjectRouteAfterSwitch("/objectives/42/")).toBe("/objectives");
    expect(safeProjectRouteAfterSwitch("/tasks")).toBeNull();
    expect(safeProjectRouteAfterSwitch("/admin")).toBeNull();
    expect(safeProjectRouteAfterSwitch("/join")).toBeNull();
  });

  it("邀请与平台管理属于不依赖当前项目的路由", () => {
    expect(isProjectIndependentRoute("/join")).toBe(true);
    expect(isProjectIndependentRoute("/transfer")).toBe(true);
    expect(isProjectIndependentRoute("/admin")).toBe(true);
    expect(isProjectIndependentRoute("/today")).toBe(false);
    expect(isProjectIndependentRoute("/objectives/1")).toBe(false);
  });
});
