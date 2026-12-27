import { describe, expect, it } from "vitest";
import { can, capabilitiesForRole } from "@pdca/shared";

describe("project role capabilities", () => {
  it("viewer 没有任何写能力", () => {
    expect(capabilitiesForRole("viewer")).toEqual([]);
    expect(can("viewer", "objective:create")).toBe(false);
    expect(can("viewer", "work_item:update")).toBe(false);
    expect(can("viewer", "objective:comment")).toBe(false);
  });

  it("editor 能推进业务，但不能项目管理和成员管理", () => {
    expect(can("editor", "objective:create")).toBe(true);
    expect(can("editor", "objective:checkin")).toBe(true);
    expect(can("editor", "work_item:update")).toBe(true);
    expect(can("editor", "project:update")).toBe(false);
    expect(can("editor", "project:members:manage")).toBe(false);
  });

  it("owner 拥有业务与项目管理全部能力", () => {
    expect(can("owner", "project:update")).toBe(true);
    expect(can("owner", "project:members:manage")).toBe(true);
    expect(can("owner", "objective:reopen")).toBe(true);
    expect(can("owner", "work_item:worklog")).toBe(true);
  });
});
