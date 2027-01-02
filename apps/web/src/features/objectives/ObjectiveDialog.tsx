import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  validateMetricDefinition,
  type MetricDirection,
  type ObjectivePriority,
  type ObjectiveSummary,
} from "@pdca/shared";
import { ApiError, objectivesApi, projectsApi } from "../../api/client";
import { useAuth } from "../../lib/auth";
import {
  DIRECTION_LABEL,
  OBJECTIVE_PRIORITY,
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
  const { t } = useTranslation();
  const { user } = useAuth();
  const { currentProject } = useProject();
  const projectId = currentProject?.id;
  const metric = objective?.metric ?? null;
  const [title, setTitle] = useState(objective?.title ?? "");
  const [description, setDescription] = useState(objective?.description ?? "");
  const [successCriteria, setSuccessCriteria] = useState(objective?.successCriteria ?? "");
  const [priority, setPriority] = useState<ObjectivePriority>(objective?.priority ?? "p2");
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
  const [ownerId, setOwnerId] = useState(objective?.ownerId ?? user?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const editing = Boolean(objective);
  const detail = useQuery({
    queryKey: ["project-detail", projectId],
    queryFn: () => projectsApi.detail(projectId!),
    enabled: Boolean(projectId),
  });
  const members = (detail.data?.members ?? []).filter((member) => member.userId !== null);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    if (!title.trim()) return setError(t("objectives.dialog.titleRequired"));
    if (!successCriteria.trim()) return setError(t("objectives.dialog.criteriaRequired"));
    if (!ownerId) return setError(t("objectives.dialog.ownerRequired"));
    const days = Number(cadenceDays);
    if (!Number.isInteger(days) || days < 1 || days > 365)
      return setError(t("objectives.dialog.cadenceRange"));

    let metricInput = null;
    if (metricEnabled) {
      if (!metricName.trim()) return setError(t("objectives.dialog.metricNameRequired"));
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
      priority,
      ownerId,
      dueAt: endOfDayFromDateInput(dueDate),
      nextCheckAt: morningFromDateInput(nextCheckDate),
      checkinCadenceDays: days,
      metric: metricInput,
    };

    if (!projectId) return setError(t("objectives.checkin.error.projectRequired"));
    setBusy(true);
    try {
      if (objective) await objectivesApi.update(projectId, objective.id, payload);
      else await objectivesApi.create(projectId, payload);
      onSaved();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t("objectives.dialog.saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={editing ? t("objectives.dialog.editTitle") : t("objectives.dialog.newTitle")}
      subtitle={editing ? objective?.title : t("objectives.dialog.newSubtitle")}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--ghost" type="button" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button className="btn btn--primary" type="submit" form="objective-form" disabled={busy}>
            {busy
              ? t("common.saving")
              : editing
                ? t("common.saveChanges")
                : t("objectives.dialog.create")}
          </button>
        </>
      }
    >
      <form id="objective-form" onSubmit={(event) => void submit(event)}>
        {error && <div className="form-error">{error}</div>}
        <label className="form-field">
          <span className="form-label">{t("objectives.dialog.fields.title")}</span>
          <input
            className="form-input"
            data-autofocus
            maxLength={200}
            placeholder={t("objectives.dialog.fields.titlePlaceholder")}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label className="form-field">
          <span className="form-label">
            {t("objectives.dialog.fields.description")} <small>{t("common.optional")}</small>
          </span>
          <textarea
            className="form-textarea"
            rows={2}
            placeholder={t("objectives.dialog.fields.descriptionPlaceholder")}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        <label className="form-field">
          <span className="form-label">{t("objectives.dialog.fields.criteria")}</span>
          <textarea
            className="form-textarea"
            rows={3}
            placeholder={t("objectives.dialog.fields.criteriaPlaceholder")}
            value={successCriteria}
            onChange={(event) => setSuccessCriteria(event.target.value)}
          />
        </label>

        <div className="form-row">
          <label className="form-field">
            <span className="form-label">
              {t("objectives.dialog.fields.dueDate")} <small>{t("common.optional")}</small>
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
              {t("objectives.dialog.fields.nextCheck")} <small>{t("common.optional")}</small>
            </span>
            <input
              className="form-input"
              type="date"
              value={nextCheckDate}
              onChange={(event) => setNextCheckDate(event.target.value)}
            />
          </label>
        </div>
        <div className="form-row">
          <label className="form-field">
            <span className="form-label">{t("objectives.dialog.fields.priority")}</span>
            <select
              className="form-select"
              value={priority}
              onChange={(event) => setPriority(event.target.value as ObjectivePriority)}
            >
              {(Object.keys(OBJECTIVE_PRIORITY) as ObjectivePriority[]).map((value) => (
                <option key={value} value={value}>
                  {OBJECTIVE_PRIORITY[value].label}
                </option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span className="form-label">{t("objectives.dialog.fields.cadence")}</span>
            <input
              className="form-input"
              type="number"
              min={1}
              max={365}
              value={cadenceDays}
              onChange={(event) => setCadenceDays(event.target.value)}
            />
          </label>
        </div>

        <label className="form-field">
          <span className="form-label">{t("objectives.dialog.fields.owner")}</span>
          <select
            className="form-select"
            required
            value={ownerId}
            onChange={(event) => setOwnerId(event.target.value)}
          >
            {members.map((member) => (
              <option key={member.id} value={member.userId ?? ""}>
                {member.email}
              </option>
            ))}
            {ownerId && !members.some((member) => member.userId === ownerId) && (
              <option value={ownerId}>{ownerId === user?.id ? user?.email : ownerId}</option>
            )}
          </select>
        </label>

        <div className="form-section">
          <label className="form-check">
            <input
              type="checkbox"
              checked={metricEnabled}
              onChange={(event) => setMetricEnabled(event.target.checked)}
            />
            <span>
              <strong>{t("objectives.dialog.fields.addMetric")}</strong>
              <br />
              <small>{t("objectives.dialog.fields.addMetricHint")}</small>
            </span>
          </label>
          {metricEnabled && (
            <div className="metric-fields">
              <div className="form-row">
                <label className="form-field">
                  <span className="form-label">{t("objectives.dialog.fields.metricName")}</span>
                  <input
                    className="form-input"
                    placeholder={t("objectives.dialog.fields.metricNamePlaceholder")}
                    value={metricName}
                    onChange={(event) => setMetricName(event.target.value)}
                  />
                </label>
                <label className="form-field">
                  <span className="form-label">
                    {t("objectives.dialog.fields.metricUnit")} <small>{t("common.optional")}</small>
                  </span>
                  <input
                    className="form-input"
                    placeholder={t("objectives.dialog.fields.metricUnitPlaceholder")}
                    value={metricUnit}
                    onChange={(event) => setMetricUnit(event.target.value)}
                  />
                </label>
              </div>
              <label className="form-field">
                <span className="form-label">{t("objectives.dialog.fields.metricDirection")}</span>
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
                  <span className="form-label">{t("objectives.dialog.fields.baseline")}</span>
                  <input
                    className="form-input"
                    type="number"
                    step="any"
                    value={baseline}
                    onChange={(event) => setBaseline(event.target.value)}
                  />
                </label>
                <label className="form-field">
                  <span className="form-label">{t("objectives.dialog.fields.current")}</span>
                  <input
                    className="form-input"
                    type="number"
                    step="any"
                    value={current}
                    onChange={(event) => setCurrent(event.target.value)}
                  />
                </label>
                <label className="form-field">
                  <span className="form-label">{t("objectives.dialog.fields.target")}</span>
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
