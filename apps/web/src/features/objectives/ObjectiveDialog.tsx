import { useState, type FormEvent } from "react";
import {
  validateMetricDefinition,
  type MetricDirection,
  type ObjectiveSummary,
} from "@pdca/shared";
import { ApiError, objectivesApi } from "../../api/client";
import {
  DIRECTION_LABEL,
  dateInputValue,
  endOfDayFromDateInput,
  morningFromDateInput,
} from "../../lib/format";
import { useProject } from "../../lib/project";
import { Modal } from "../../lib/ui";
import { parseMetricValues } from "./metric-input";

interface ObjectiveDialogProps {
  objective?: ObjectiveSummary;
  onClose: () => void;
  onSaved: () => void;
}

export function ObjectiveDialog({ objective, onClose, onSaved }: ObjectiveDialogProps) {
  const { currentProject } = useProject();
  const projectId = currentProject?.id;
  const metric = objective?.metric ?? null;
  const [title, setTitle] = useState(objective?.title ?? "");
  const [description, setDescription] = useState(objective?.description ?? "");
  const [successCriteria, setSuccessCriteria] = useState(objective?.successCriteria ?? "");
  const [dueDate, setDueDate] = useState(dateInputValue(objective?.dueAt));
  const [nextCheckDate, setNextCheckDate] = useState(dateInputValue(objective?.nextCheckAt));
  const [cadenceDays, setCadenceDays] = useState(String(objective?.checkinCadenceDays ?? 7));
  const [metricEnabled, setMetricEnabled] = useState(Boolean(metric));
  const [metricName, setMetricName] = useState(metric?.name ?? "");
  const [metricUnit, setMetricUnit] = useState(metric?.unit ?? "");
  const [metricDirection, setMetricDirection] = useState<MetricDirection>(
    metric?.direction ?? "lower_is_better",
  );
  const [baseline, setBaseline] = useState(metric ? String(metric.baseline) : "");
  const [target, setTarget] = useState(metric ? String(metric.target) : "");
  const [current, setCurrent] = useState(metric ? String(metric.current) : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const editing = Boolean(objective);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    if (!title.trim()) return setError("目标标题不能为空");
    if (!successCriteria.trim()) return setError("成功标准不能为空");
    const days = Number(cadenceDays);
    if (!Number.isInteger(days) || days < 1 || days > 365)
      return setError("检查间隔必须是 1 到 365 天");

    let metricInput = null;
    if (metricEnabled) {
      if (!metricName.trim()) return setError("指标名称不能为空");
      const parsed = parseMetricValues({ baseline, target, current });
      if (parsed.values === null) return setError(parsed.error);
      const definition = {
        name: metricName.trim(),
        unit: metricUnit.trim() || null,
        direction: metricDirection,
        baseline: parsed.values.baseline,
        target: parsed.values.target,
        current: parsed.values.current,
      };
      const metricError = validateMetricDefinition(definition);
      if (metricError) return setError(metricError);
      metricInput = definition;
    }

    const payload = {
      title: title.trim(),
      description: description.trim() || null,
      successCriteria: successCriteria.trim(),
      dueAt: endOfDayFromDateInput(dueDate),
      nextCheckAt: morningFromDateInput(nextCheckDate),
      checkinCadenceDays: days,
      metric: metricInput,
    };

    if (!projectId) return setError("请选择项目");
    setBusy(true);
    try {
      if (objective) await objectivesApi.update(projectId, objective.id, payload);
      else await objectivesApi.create(projectId, payload);
      onSaved();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "保存失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={editing ? "编辑目标" : "新建目标"}
      subtitle={editing ? objective?.title : "定义一个要达成的结果，以及用来判断结果的证据。"}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--ghost" type="button" onClick={onClose}>
            取消
          </button>
          <button className="btn btn--primary" type="submit" form="objective-form" disabled={busy}>
            {busy ? "保存中…" : editing ? "保存更改" : "创建目标"}
          </button>
        </>
      }
    >
      <form id="objective-form" onSubmit={(event) => void submit(event)}>
        {error && <div className="form-error">{error}</div>}
        <label className="form-field">
          <span className="form-label">目标标题</span>
          <input
            className="form-input"
            data-autofocus
            maxLength={200}
            placeholder="要达成什么结果？"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label className="form-field">
          <span className="form-label">
            描述 <small>可选</small>
          </span>
          <textarea
            className="form-textarea"
            rows={2}
            placeholder="补充背景或范围"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        <label className="form-field">
          <span className="form-label">成功标准</span>
          <textarea
            className="form-textarea"
            rows={3}
            placeholder="怎样算达成？检查时会对照这段标准。"
            value={successCriteria}
            onChange={(event) => setSuccessCriteria(event.target.value)}
          />
        </label>

        <div className="form-row">
          <label className="form-field">
            <span className="form-label">
              截止日期 <small>可选</small>
            </span>
            <input
              className="form-input"
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
            />
          </label>
          <label className="form-field">
            <span className="form-label">
              下次检查 <small>可选</small>
            </span>
            <input
              className="form-input"
              type="date"
              value={nextCheckDate}
              onChange={(event) => setNextCheckDate(event.target.value)}
            />
          </label>
        </div>
        <label className="form-field" style={{ maxWidth: 180 }}>
          <span className="form-label">检查间隔（天）</span>
          <input
            className="form-input"
            type="number"
            min={1}
            max={365}
            value={cadenceDays}
            onChange={(event) => setCadenceDays(event.target.value)}
          />
        </label>

        <div className="form-section">
          <label className="form-check">
            <input
              type="checkbox"
              checked={metricEnabled}
              onChange={(event) => setMetricEnabled(event.target.checked)}
            />
            <span>
              <strong>添加关键指标</strong>
              <br />
              <small>可选。用数字看进展，检查时记录当前值。</small>
            </span>
          </label>
          {metricEnabled && (
            <div className="metric-fields">
              <div className="form-row">
                <label className="form-field">
                  <span className="form-label">指标名称</span>
                  <input
                    className="form-input"
                    placeholder="例如：平均交付周期"
                    value={metricName}
                    onChange={(event) => setMetricName(event.target.value)}
                  />
                </label>
                <label className="form-field">
                  <span className="form-label">
                    单位 <small>可选</small>
                  </span>
                  <input
                    className="form-input"
                    placeholder="天 / 分 / %"
                    value={metricUnit}
                    onChange={(event) => setMetricUnit(event.target.value)}
                  />
                </label>
              </div>
              <label className="form-field">
                <span className="form-label">方向</span>
                <select
                  className="form-select"
                  value={metricDirection}
                  onChange={(event) => setMetricDirection(event.target.value as MetricDirection)}
                >
                  {(Object.keys(DIRECTION_LABEL) as MetricDirection[]).map((direction) => (
                    <option key={direction} value={direction}>
                      {DIRECTION_LABEL[direction]}
                    </option>
                  ))}
                </select>
              </label>
              <div className="form-grid-3">
                <label className="form-field">
                  <span className="form-label">基线</span>
                  <input
                    className="form-input"
                    type="number"
                    step="any"
                    value={baseline}
                    onChange={(event) => setBaseline(event.target.value)}
                  />
                </label>
                <label className="form-field">
                  <span className="form-label">当前</span>
                  <input
                    className="form-input"
                    type="number"
                    step="any"
                    value={current}
                    onChange={(event) => setCurrent(event.target.value)}
                  />
                </label>
                <label className="form-field">
                  <span className="form-label">目标</span>
                  <input
                    className="form-input"
                    type="number"
                    step="any"
                    value={target}
                    onChange={(event) => setTarget(event.target.value)}
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}
