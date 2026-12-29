import { describe, expect, it } from "vitest";
import { isoWeekBounds, shiftIsoWeek, weekStart } from "./week-range";

describe("ISO 周导航", () => {
  it("按周键前后移动，跨年不跳周", () => {
    expect(shiftIsoWeek("2026-W01", -1)).toBe("2025-W52");
    expect(shiftIsoWeek("2025-W52", 1)).toBe("2026-W01");
    expect(shiftIsoWeek("2026-W53", 1)).toBe("2027-W01");
    expect(shiftIsoWeek("2026-W53", -1)).toBe("2026-W52");
  });

  it("由周键直接得到周一至周日，不依赖本地时区换算 instant", () => {
    const bounds = isoWeekBounds("2026-W01");
    expect(bounds?.start.format("YYYY-MM-DD")).toBe("2025-12-29");
    expect(bounds?.end.format("YYYY-MM-DD")).toBe("2026-01-04");
    expect(bounds?.start.format("dddd")).toBe("Monday");
  });

  it("拒绝不存在的周键", () => {
    expect(weekStart("2025-W53")).toBeNull();
    expect(weekStart("2026-W00")).toBeNull();
    expect(weekStart("bad")).toBeNull();
  });
});
