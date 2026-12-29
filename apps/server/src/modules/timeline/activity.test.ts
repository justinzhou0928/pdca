import { describe, expect, it } from "vitest";
import { activitySummary } from "./activity.js";

describe("activity summaries", () => {
  it("把状态变化写成可读的中文事件", () => {
    expect(
      activitySummary("work_item.status_changed", { title: "联调", from: "doing", to: "done" }),
    ).toBe("将「联调」从「进行中」移到「已完成」");
  });

  it("检查事件使用检查状态，而不是原始枚举", () => {
    expect(activitySummary("check_in.created", { status: "caution", decision: "continue" })).toBe(
      "提交检查 · 需要关注",
    );
  });

  it("目标关闭区分达成与终止", () => {
    expect(
      activitySummary("objective.closed", { title: "缩短交付周期", outcome: "achieved" }),
    ).toContain("完成目标");
    expect(
      activitySummary("objective.closed", { title: "缩短交付周期", outcome: "cancelled" }),
    ).toContain("终止目标");
  });

  it("工时事件显示数字分钟数", () => {
    expect(activitySummary("worklog.created", { minutes: 45, itemTitle: "联调" })).toBe(
      "记录 45 分钟工时",
    );
  });
});
