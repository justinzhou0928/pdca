import type { ObjectiveMetric, ObjectiveProgress, WorkCounts } from "./types.js";

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/**
 * Percentage toward the target, on a 0–100 scale.
 * - lower_is_better: baseline 14 → target 11.2, current 12.5 = 54%
 * - higher_is_better: baseline 4.0 → target 4.5, current 4.3 = 60%
 * Invalid / degenerate definitions yield 0 so they are visible rather than silently 100.
 */
export function metricPercent(metric: ObjectiveMetric): number {
  const span = metric.target - metric.baseline;
  if (!Number.isFinite(span) || span === 0) return 0;
  const achieved = metric.current - metric.baseline;
  return Math.round(clamp((achieved / span) * 100, 0, 100));
}

export function objectiveProgress(
  metric: ObjectiveMetric | null,
  workCounts: WorkCounts,
): ObjectiveProgress {
  if (metric) {
    return { percent: metricPercent(metric), source: "metric" };
  }
  if (workCounts.total <= 0) return { percent: 0, source: "work_items" };
  return {
    percent: Math.round((workCounts.done / workCounts.total) * 100),
    source: "work_items",
  };
}

/** Validate the metric direction before accepting it. Error text is intentionally user-facing. */
export function validateMetricDefinition(metric: ObjectiveMetric): string | null {
  if (!metric.name.trim()) return "指标名称不能为空";
  if (
    !Number.isFinite(metric.baseline) ||
    !Number.isFinite(metric.target) ||
    !Number.isFinite(metric.current)
  ) {
    return "指标值必须是数字";
  }
  if (metric.direction === "lower_is_better" && metric.target >= metric.baseline) {
    return "越低越好的指标，目标值必须小于基线值";
  }
  if (metric.direction === "higher_is_better" && metric.target <= metric.baseline) {
    return "越高越好的指标，目标值必须大于基线值";
  }
  return null;
}
