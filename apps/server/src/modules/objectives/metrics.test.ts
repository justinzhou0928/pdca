import { describe, expect, it } from "vitest";
import {
  metricPercent,
  objectiveProgress,
  validateMetricDefinition,
  type ObjectiveMetric,
} from "@pdca/shared";

const lower: ObjectiveMetric = {
  name: "交付周期",
  unit: "天",
  direction: "lower_is_better",
  baseline: 14,
  target: 11.2,
  current: 12.5,
};

describe("objective metric progress", () => {
  it("越低越好的指标按基线到目标的比例计算", () => {
    expect(metricPercent(lower)).toBe(54);
  });

  it("越高越好的指标计算方向相反", () => {
    expect(
      metricPercent({
        ...lower,
        direction: "higher_is_better",
        baseline: 4,
        target: 4.5,
        current: 4.3,
      }),
    ).toBe(60);
  });

  it("超出目标时夹取到 0–100", () => {
    expect(metricPercent({ ...lower, current: 9 })).toBe(100);
    expect(metricPercent({ ...lower, current: 20 })).toBe(0);
  });

  it("没有指标时退回任务完成率", () => {
    expect(objectiveProgress(null, { done: 3, total: 4 })).toEqual({
      percent: 75,
      source: "work_items",
    });
    expect(objectiveProgress(null, { done: 0, total: 0 })).toEqual({
      percent: 0,
      source: "work_items",
    });
  });

  it("拒绝同向但目标不在基线上方的指标定义", () => {
    expect(validateMetricDefinition({ ...lower, target: 16 })).toContain("目标值必须小于基线值");
    expect(
      validateMetricDefinition({
        ...lower,
        direction: "higher_is_better",
        baseline: 4,
        target: 3,
        current: 3.5,
      }),
    ).toContain("目标值必须大于基线值");
    expect(validateMetricDefinition(lower)).toBeNull();
  });
});
