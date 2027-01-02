import { useEffect, useRef, useState, type FormEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type {
  CheckInDecision,
  CheckInStatus,
  CreateCheckInInput,
  ObjectiveSummary,
} from "@pdca/shared";
import { ApiError, objectivesApi } from "../../api/client";
import { invalidateObjectiveViews } from "../../lib/cache";
import { CHECK_STATUS, DECISION_LABEL, WORK_STATUS } from "../../lib/format";
import { useProject } from "../../lib/project";
import { newRequestId } from "../../lib/request-id";
import { useToast } from "../../lib/toast";
import { Drawer, Icon } from "../../lib/ui";
import { CloseObjectiveConfirm } from "./CloseObjectiveConfirm";

const STATUS_OPTIONS: Array<{ value: CheckInStatus; desc: string; tone: string }> = [
  { value: "on_track", desc: "objectives.checkin.statusDesc.on_track", tone: "green" },
  { value: "caution", desc: "objectives.checkin.statusDesc.caution", tone: "amber" },
  { value: "off_track", desc: "objectives.checkin.statusDesc.off_track", tone: "red" },
];

const DECISION_OPTIONS: CheckInDecision[] = ["continue", "adjust", "complete", "stop"];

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
  const { t } = useTranslation();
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
  const [confirmOpen, setConfirmOpen] = useState(false);
  const requestId = useRef<string | null>(null);
  const closingDecision = decision === "complete" || decision === "stop" ? decision : null;
  const closing = closingDecision !== null;
  const previous = objective.latestCheck;
  const previousFollowUp = objective.latestFollowUp;

  useEffect(() => {
    if (!closingDecision) setConfirmOpen(false);
  }, [closingDecision]);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    const invalid = validate();
    if (invalid) return setError(invalid);
    if (closing) {
      setConfirmOpen(true);
      return;
    }
    await sendCheckIn();
  }

  function validate(): string | null {
    if (!result.trim()) return t("objectives.checkin.error.resultRequired");
    if (decision === "complete" && !retrospective.trim()) {
      return t("objectives.checkin.error.retrospectiveRequired");
    }
    const parsedMetric = metricValue.trim() === "" ? null : Number(metricValue);
    if (objective.metric && (parsedMetric === null || !Number.isFinite(parsedMetric))) {
      return t("objectives.checkin.error.metricRequired");
    }
    return null;
  }

  async function sendCheckIn(): Promise<void> {
    const invalid = validate();
    if (invalid) {
      setConfirmOpen(false);
      setError(invalid);
      return;
    }
    const parsedMetric = metricValue.trim() === "" ? null : Number(metricValue);
    if (!requestId.current) requestId.current = newRequestId();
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

    if (!projectId) return setError(t("objectives.checkin.error.projectRequired"));
    setBusy(true);
    try {
      await objectivesApi.submitCheckIn(projectId, objective.id, input);
      requestId.current = null;
      await invalidateObjectiveViews(queryClient, projectId, objective.id);
      toast.showToast(
        decision === "complete"
          ? t("objectives.checkin.toast.completed")
          : decision === "stop"
            ? t("objectives.checkin.toast.stopped")
            : t("objectives.checkin.toast.submitted"),
      );
      onSubmitted?.();
      onClose();
    } catch (cause) {
      setConfirmOpen(false);
      setError(cause instanceof ApiError ? cause.message : t("objectives.checkin.error.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer onClose={onClose} titleId="checkin-title">
      <header className="drawer__header">
        <div className="drawer__header-main">
          <div className="drawer__eyebrow">{t("objectives.checkin.eyebrow")}</div>
          <Dialog.Title id="checkin-title">{t("objectives.checkin.title")}</Dialog.Title>
          <p>{objective.title}</p>
        </div>
        <button
          className="drawer__close"
          type="button"
          aria-label={t("common.close")}
          onClick={onClose}
        >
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
            <div className="eyebrow">{t("objectives.checkin.contextTitle")}</div>
            <p>{objective.successCriteria}</p>
            <div className="drawer-context__stats">
              <span>
                <Icon name="tasks" />{" "}
                {t("objectives.checkin.tasksCount", {
                  done: objective.workCounts.done,
                  total: objective.workCounts.total,
                })}
              </span>
              {objective.metric && (
                <span>
                  <Icon name="trend" />{" "}
                  {t("objectives.checkin.metricSummary", {
                    name: objective.metric.name,
                    current: objective.metric.current,
                    target: objective.metric.target,
                    unit: objective.metric.unit ? ` ${objective.metric.unit}` : "",
                  })}
                </span>
              )}
            </div>
          </div>

          {previous && (
            <div className="drawer-context drawer-context--previous">
              <div className="eyebrow">{t("objectives.checkin.previous.title")}</div>
              <p>
                {previous.nextStep
                  ? t("objectives.checkin.previous.nextStep", {
                      decision: DECISION_LABEL[previous.decision],
                      nextStep: previous.nextStep,
                    })
                  : t("objectives.checkin.previous.noNextStep", {
                      decision: DECISION_LABEL[previous.decision],
                    })}
              </p>
              {previousFollowUp && (
                <div className="drawer-context__stats">
                  <span>
                    <Icon name="tasks" />{" "}
                    {t("objectives.checkin.previous.followUp", {
                      title: previousFollowUp.title,
                      status: WORK_STATUS[previousFollowUp.status].label,
                    })}
                  </span>
                </div>
              )}
            </div>
          )}

          {error && <div className="form-error">{error}</div>}

          <div className="field-label">{t("objectives.checkin.fields.currentStatus")}</div>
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
                <small>{t(option.desc)}</small>
              </button>
            ))}
          </div>

          <label className="field-label" htmlFor="checkin-result">
            {t("objectives.checkin.fields.actualResult")} <span className="required">*</span>
          </label>
          <textarea
            id="checkin-result"
            className="textarea"
            rows={4}
            data-autofocus
            placeholder={t("objectives.checkin.fields.actualResultPlaceholder")}
            value={result}
            onChange={(event) => setResult(event.target.value)}
          />

          {objective.metric && (
            <>
              <label className="field-label" htmlFor="checkin-metric">
                {t("objectives.checkin.fields.metricCurrent", { name: objective.metric.name })}{" "}
                <span className="required">*</span>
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
                  {t("objectives.checkin.fields.metricTarget", {
                    value: `${objective.metric.target}${objective.metric.unit ? ` ${objective.metric.unit}` : ""}`,
                  })}
                </span>
              </div>
            </>
          )}

          <label className="field-label" htmlFor="checkin-blockers">
            {t("objectives.checkin.fields.blockers")}{" "}
            <span className="optional">{t("common.optional")}</span>
          </label>
          <textarea
            id="checkin-blockers"
            className="textarea textarea--short"
            rows={2}
            placeholder={t("objectives.checkin.fields.blockersPlaceholder")}
            value={blockers}
            onChange={(event) => setBlockers(event.target.value)}
          />

          <label className="field-label" htmlFor="checkin-next">
            {t("objectives.checkin.fields.nextStep")}{" "}
            <span className="optional">{t("common.optional")}</span>
          </label>
          <textarea
            id="checkin-next"
            className="textarea textarea--short"
            rows={2}
            placeholder={t("objectives.checkin.fields.nextStepPlaceholder")}
            value={nextStep}
            onChange={(event) => setNextStep(event.target.value)}
          />
          <label className="follow-task-row">
            <input
              type="checkbox"
              checked={createFollowUp}
              onChange={(event) => setCreateFollowUp(event.target.checked)}
            />
            <span>{t("objectives.checkin.fields.followUp")}</span>
            <span>
              {closing
                ? t("objectives.checkin.fields.followUpClosing")
                : t("objectives.checkin.fields.followUpOpen")}
            </span>
          </label>

          <div className="field-label">{t("objectives.checkin.fields.afterCheck")}</div>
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
                {decision === "complete"
                  ? t("objectives.checkin.fields.retrospective")
                  : t("objectives.checkin.fields.stopRetrospective")}{" "}
                {decision === "complete" && <span className="required">*</span>}
              </label>
              <textarea
                id="checkin-retrospective"
                className="textarea textarea--short"
                rows={3}
                placeholder={t("objectives.checkin.fields.retrospectivePlaceholder")}
                value={retrospective}
                onChange={(event) => setRetrospective(event.target.value)}
              />
            </div>
          )}
        </div>

        <footer className="drawer__footer">
          <span className="drawer__footer-note">{t("objectives.checkin.footerNote")}</span>
          <div className="drawer__footer-actions">
            <button className="btn btn--ghost" type="button" onClick={onClose}>
              {t("common.cancel")}
            </button>
            <button className="btn btn--primary" type="submit" disabled={busy}>
              <Icon name="send" />{" "}
              {busy ? t("objectives.checkin.submitting") : t("objectives.checkin.submit")}
            </button>
          </div>
        </footer>
      </form>
      {closingDecision && (
        <CloseObjectiveConfirm
          objective={objective}
          decision={closingDecision}
          busy={busy}
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          onConfirm={() => void sendCheckIn()}
        />
      )}
    </Drawer>
  );
}
