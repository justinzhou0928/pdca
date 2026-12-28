export interface MetricRawValues {
  baseline: string;
  target: string;
  current: string;
}

export type MetricParseResult =
  | { values: { baseline: number; target: number; current: number }; error: null }
  | { values: null; error: string };

const METRIC_FIELDS: Array<{ key: keyof MetricRawValues; label: string }> = [
  { key: "baseline", label: "基线" },
  { key: "target", label: "目标" },
  { key: "current", label: "当前值" },
];

/** 保留表单原始字符串校验：空白不能被 Number("") 静默转换为 0。 */
export function parseMetricValues(raw: MetricRawValues): MetricParseResult {
  const values: Partial<Record<keyof MetricRawValues, number>> = {};
  for (const { key, label } of METRIC_FIELDS) {
    const text = raw[key].trim();
    if (!text) return { values: null, error: `${label}不能为空` };
    const value = Number(text);
    if (!Number.isFinite(value)) return { values: null, error: `${label}必须是数字` };
    values[key] = value;
  }
  return {
    values: {
      baseline: values.baseline!,
      target: values.target!,
      current: values.current!,
    },
    error: null,
  };
}
