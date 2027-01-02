import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { ObjectiveSummary } from "@pdca/shared";
import { OBJECTIVE_PRIORITY, OBJECTIVE_STATUS, formatDate } from "../../lib/format";
import { Avatar, Icon, ProgressBar, StatusPill } from "../../lib/ui";

export function ObjectiveCard({ objective }: { objective: ObjectiveSummary }) {
  const { t } = useTranslation();
  const meta = OBJECTIVE_STATUS[objective.status];
  const fillTone =
    objective.status === "caution" || objective.status === "off_track"
      ? "tone-fill-amber"
      : objective.status === "achieved"
        ? "tone-fill-green"
        : "";
  const closed = objective.status === "achieved" || objective.status === "cancelled";
  const metric = objective.metric;
  const unit = metric?.unit ? ` ${metric.unit}` : "";

  return (
    <Link
      className={`card objective-card${closed ? " is-done" : ""}`}
      to={`/objectives/${objective.id}`}
      aria-label={t("objectives.card.openAria", { title: objective.title })}
    >
      <div className="objective-card__top">
        <div className="objective-card__meta">
          <StatusPill status={objective.status} />
          <span
            className={`priority-tag priority-tag--${objective.priority}`}
            title={OBJECTIVE_PRIORITY[objective.priority].label}
          >
            {objective.priority.toUpperCase()}
          </span>
        </div>
        <span className="plain-tag">
          <Icon name="calendar" />{" "}
          {closed
            ? t("objectives.card.closed")
            : t("objectives.card.checkEvery", { days: objective.checkinCadenceDays })}
        </span>
      </div>
      <h2>{objective.title}</h2>
      <p className="objective-desc">{objective.description || objective.successCriteria}</p>

      <div className="metric-box">
        {metric ? (
          <>
            <div className="metric-box__label">
              <span>{t("objectives.side.keyResult")}</span>
              <strong>{metric.name}</strong>
            </div>
            <div className="metric-values">
              <strong>
                {metric.current}
                {unit}
              </strong>
              <span className="arrow">→</span>
              <span className="target">
                {t("objectives.card.goalValue", { value: `${metric.target}${unit}` })}
              </span>
            </div>
            <div className="metric-bar">
              <ProgressBar value={objective.progress.percent} tone={fillTone} />
              <span>
                {t("objectives.card.attainment", { percent: objective.progress.percent })}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="metric-box__label">
              <span>{t("objectives.card.taskProgress")}</span>
              <strong>{t("objectives.card.noMetric")}</strong>
            </div>
            <div className="metric-values">
              <strong>{objective.progress.percent}%</strong>
              <span className="arrow">·</span>
              <span className="target">
                {t("objectives.card.tasksCompleted", {
                  done: objective.workCounts.done,
                  total: objective.workCounts.total,
                })}
              </span>
            </div>
            <div className="metric-bar">
              <ProgressBar value={objective.progress.percent} tone={fillTone} />
              <span>{closed ? meta.label : t("objectives.card.byTaskCount")}</span>
            </div>
          </>
        )}
      </div>

      <div className="objective-card__footer">
        <span className="owner">
          <Avatar actor={objective.owner} />
          <span>{objective.owner?.name ?? t("common.unassigned")}</span>
        </span>
        <div className="fact-list">
          <span>
            <Icon name="tasks" />{" "}
            {t("objectives.card.taskCount", {
              done: objective.workCounts.done,
              total: objective.workCounts.total,
            })}
          </span>
          <span>
            <Icon name="clock" />{" "}
            {closed
              ? t("objectives.card.closed")
              : t("objectives.card.due", { date: formatDate(objective.dueAt) })}
          </span>
        </div>
      </div>
    </Link>
  );
}
