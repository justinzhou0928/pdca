import { useRef, useState, type FormEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useQueryClient } from "@tanstack/react-query";
import type {
  CheckInDecision,
  CheckInStatus,
  CreateCheckInInput,
  ObjectiveSummary,
} from "@pdca/shared";
import { ApiError, objectivesApi } from "../../api/client";
import { invalidateObjectiveViews } from "../../lib/cache";
import { CHECK_STATUS } from "../../lib/format";
import { useProject } from "../../lib/project";
import { useToast } from "../../lib/toast";
import { Drawer, Icon } from "../../lib/ui";

const STATUS_OPTIONS: Array<{ value: CheckInStatus; desc: string; tone: string }> = [
  { value: "on_track", desc: "按计划接近成功标准", tone: "green" },
  { value: "caution", desc: "有风险，但还有调整空间", tone: "amber" },
  { value: "off_track", desc: "需要改变计划或寻求支持", tone: "red" },
];

const DECISION_OPTIONS: CheckInDecision[] = ["continue", "adjust", "complete", "stop"];
const DECISION_LABEL: Record<CheckInDecision, string> = {
  continue: "继续推进",
  adjust: "调整计划",
  complete: "完成并复盘",
  stop: "终止",
};

function initialStatus(status: ObjectiveSummary["status"]): CheckInStatus {
  return status === "caution" || status === "off_track" ? status : "on_track";
}

export function CheckInDrawer({
  objective,
  onClose,
  onSubmitted,
}: {
  objective: ObjectiveSummary;
  onClose: () => void;
  onSubmitted?: () => void;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { currentProject } = useProject();
  const projectId = currentProject?.id;
  const [status, setStatus] = useState<CheckInStatus>(initialStatus(objective.status));
  const [decision, setDecision] = useState<CheckInDecision>("continue");
  const [result, setResult] = useState("");
  const [blockers, setBlockers] = useState("");
  const [nextStep, setNextStep] = useState("");
  const [retrospective, setRetrospective] = useState("");
  const [metricValue, setMetricValue] = useState(
    objective.metric ? String(objective.metric.current) : "",
  );
  const [createFollowUp, setCreateFollowUp] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const requestId = useRef<string | null>(null);
  const closing = decision === "complete" || decision === "stop";

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    if (!result.trim()) return setError("请填写本次实际结果");
    if (decision === "complete" && !retrospective.trim())
      return setError("选择完成并复盘时必须填写复盘");

    const parsedMetric = metricValue.trim() === "" ? null : Number(metricValue);
    if (objective.metric && (parsedMetric === null || !Number.isFinite(parsedMetric))) {
      return setError("请填写本次指标值");
    }
    if (!requestId.current) requestId.current = crypto.randomUUID();
    const input: CreateCheckInInput = {
      clientRequestId: requestId.current,
      status,
      result: result.trim(),
      blockers: blockers.trim() || null,
      nextStep: nextStep.trim() || null,
      decision,
      metricValue: parsedMetric,
      retrospective: closing ? retrospective.trim() || null : null,
      createFollowUp: createFollowUp && nextStep.trim().length > 0,
    };

    if (!projectId) return setError("请选择项目");
    setBusy(true);
    try {
      await objectivesApi.submitCheckIn(projectId, objective.id, input);
      requestId.current = null;
      await invalidateObjectiveViews(queryClient, projectId, objective.id);
      toast.showToast(
        decision === "complete"
          ? "目标已完成，检查与复盘已保存"
          : decision === "stop"
            ? "目标已终止"
            : "检查已提交，下一轮检查已安排",
      );
      onSubmitted?.();
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "提交失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer onClose={onClose} titleId="checkin-title">
      <header className="drawer__header">
        <div className="drawer__header-main">
          <div className="drawer__eyebrow">检查 · CHECK</div>
          <Dialog.Title id="checkin-title">写检查</Dialog.Title>
          <p>{objective.title}</p>
        </div>
        <button className="drawer__close" type="button" aria-label="关闭" onClick={onClose}>
          <Icon name="x" />
        </button>
      </header>

      <form
        className="drawer__form"
        onSubmit={(event) => void submit(event)}
        style={{ display: "contents" }}
      >
        <div className="drawer__body">
          <div className="drawer-context">
            <div className="eyebrow">本轮对照</div>
            <p>{objective.successCriteria}</p>
            <div className="drawer-context__stats">
              <span>
                <Icon name="tasks" /> 任务 {objective.workCounts.done}/{objective.workCounts.total}
              </span>
              {objective.metric && (
                <span>
                  <Icon name="trend" /> {objective.metric.name} {objective.metric.current}
                  {objective.metric.unit ? ` ${objective.metric.unit}` : ""} →{" "}
                  {objective.metric.target}
                  {objective.metric.unit ? ` ${objective.metric.unit}` : ""}
                </span>
              )}
            </div>
          </div>

          {error && <div className="form-error">{error}</div>}

          <div className="field-label">当前状态</div>
          <div className="status-options">
            {STATUS_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`status-option${status === option.value ? " is-selected" : ""}`}
                data-tone={option.tone}
                onClick={() => setStatus(option.value)}
              >
                <strong>{CHECK_STATUS[option.value].label}</strong>
                <small>{option.desc}</small>
              </button>
            ))}
          </div>

          <label className="field-label" htmlFor="checkin-result">
            本次实际结果 <span className="required">*</span>
          </label>
          <textarea
            id="checkin-result"
            className="textarea"
            rows={4}
            data-autofocus
            placeholder="写下实际发生了什么，以及你用来判断的依据。"
            value={result}
            onChange={(event) => setResult(event.target.value)}
          />

          {objective.metric && (
            <>
              <label className="field-label" htmlFor="checkin-metric">
                {objective.metric.name} 当前值 <span className="required">*</span>
              </label>
              <div className="metric-value-row">
                <div className="form-field">
                  <input
                    id="checkin-metric"
                    className="form-input"
                    type="number"
                    step="any"
                    value={metricValue}
                    onChange={(event) => setMetricValue(event.target.value)}
                  />
                </div>
                <span className="metric-value-preview">
                  目标 {objective.metric.target}
                  {objective.metric.unit ? ` ${objective.metric.unit}` : ""}
                </span>
              </div>
            </>
          )}

          <label className="field-label" htmlFor="checkin-blockers">
            障碍 / 需要支持 <span className="optional">可选</span>
          </label>
          <textarea
            id="checkin-blockers"
            className="textarea textarea--short"
            rows={2}
            placeholder="有什么卡住了，或者需要谁帮忙？"
            value={blockers}
            onChange={(event) => setBlockers(event.target.value)}
          />

          <label className="field-label" htmlFor="checkin-next">
            下一步 <span className="optional">可选</span>
          </label>
          <textarea
            id="checkin-next"
            className="textarea textarea--short"
            rows={2}
            placeholder="接下来准备做什么？"
            value={nextStep}
            onChange={(event) => setNextStep(event.target.value)}
          />
          <label className="follow-task-row">
            <input
              type="checkbox"
              checked={createFollowUp}
              onChange={(event) => setCreateFollowUp(event.target.checked)}
            />
            <span>把“下一步”直接创建为任务</span>
            <span>{closing ? "创建为独立后续任务" : "归入本目标"}</span>
          </label>

          <div className="field-label">本次检查后</div>
          <div className="decision-options">
            {DECISION_OPTIONS.map((value) => (
              <button
                key={value}
                type="button"
                className={`decision-option${decision === value ? " is-selected" : ""}`}
                onClick={() => setDecision(value)}
              >
                {DECISION_LABEL[value]}
              </button>
            ))}
          </div>

          {closing && (
            <div className="retro-field">
              <label className="field-label" htmlFor="checkin-retrospective">
                {decision === "complete" ? "复盘" : "复盘 / 终止说明"}{" "}
                {decision === "complete" && <span className="required">*</span>}
              </label>
              <textarea
                id="checkin-retrospective"
                className="textarea textarea--short"
                rows={3}
                placeholder="发生了什么、学到了什么、之后怎么做？"
                value={retrospective}
                onChange={(event) => setRetrospective(event.target.value)}
              />
            </div>
          )}
        </div>

        <footer className="drawer__footer">
          <span className="drawer__footer-note">提交后更新目标状态，并自动写入动态。</span>
          <div className="drawer__footer-actions">
            <button className="btn btn--ghost" type="button" onClick={onClose}>
              取消
            </button>
            <button className="btn btn--primary" type="submit" disabled={busy}>
              <Icon name="send" /> {busy ? "提交中…" : "提交检查"}
            </button>
          </div>
        </footer>
      </form>
    </Drawer>
  );
}
