import i18n from "../../i18n";

export interface MetricRawValues {
  baseline: string;
  target: string;
  current: string;
}

export type MetricParseResult =
  | { values: { baseline: number; target: number; current: number }; error: null }
  | { values: null; error: string };

const METRIC_FIELDS: Array<{ key: keyof MetricRawValues; labelKey: string }> = [
  { key: "baseline", labelKey: "objectives.metric.field.baseline" },
  { key: "target", labelKey: "objectives.metric.field.target" },
  { key: "current", labelKey: "objectives.metric.field.current" },
];

/** 保留表单原始字符串校验：空白不能被 Number("") 静默转换为 0。 */
export function parseMetricValues(raw: MetricRawValues): MetricParseResult {
  const values: Partial<Record<keyof MetricRawValues, number>> = {};
  for (const { key, labelKey } of METRIC_FIELDS) {
    const text = raw[key].trim();
    const field = i18n.t(labelKey);
    if (!text) return { values: null, error: i18n.t("objectives.metric.required", { field }) };
    const value = Number(text);
    if (!Number.isFinite(value))
      return { values: null, error: i18n.t("objectives.metric.number", { field }) };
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
