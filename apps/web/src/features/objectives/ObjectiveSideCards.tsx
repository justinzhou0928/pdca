import type { Activity, ObjectiveSummary } from "@pdca/shared";
import { useTranslation } from "react-i18next";
import { activitySummaryText } from "../../lib/activity";
import { formatDate, formatDateTime } from "../../lib/format";
import { Avatar, CheckStatusPill, Icon, ProgressBar } from "../../lib/ui";

const ACTIVITY_TONES: Record<string, { tone: string; icon: string }> = {
  "comment.created": { tone: "indigo", icon: "message" },
  "worklog.created": { tone: "amber", icon: "clock" },
  "check_in.created": { tone: "green", icon: "check-circle" },
};

export function MetricSideCard({ objective }: { objective: ObjectiveSummary }) {
  const { t } = useTranslation();
  const metric = objective.metric;
  if (!metric) {
    return (
      <section className="card side-card">
        <div className="eyebrow">{t("objectives.side.taskProgress")}</div>
        <div className="metric-side__name">{t("objectives.side.noMetric")}</div>
        <div className="metric-side__value">
          <strong>{objective.progress.percent}%</strong>
          <span>{t("objectives.side.byTaskCount")}</span>
        </div>
        <ProgressBar value={objective.progress.percent} />
        <div className="metric-side__target">
          <span>{t("objectives.side.completedCount", { done: objective.workCounts.done })}</span>
          <span>{t("objectives.side.totalTasks", { total: objective.workCounts.total })}</span>
        </div>
      </section>
    );
  }
  const tone =
    objective.status === "caution" || objective.status === "off_track"
      ? "tone-fill-amber"
      : objective.status === "achieved"
        ? "tone-fill-green"
        : "";
  const unit = metric.unit ? ` ${metric.unit}` : "";
  return (
    <section className="card side-card">
      <div className="eyebrow">{t("objectives.side.keyResult")}</div>
      <div className="metric-side__name">{metric.name}</div>
      <div className="metric-side__value">
        <strong>
          {metric.current}
          {unit}
        </strong>
        <span>{t("objectives.side.goalValue", { value: `${metric.target}${unit}` })}</span>
      </div>
      <ProgressBar value={objective.progress.percent} tone={tone} />
      <div className="metric-side__target">
        <span>{t("objectives.side.baseline", { value: `${metric.baseline}${unit}` })}</span>
        <span>{t("objectives.side.attainment", { percent: objective.progress.percent })}</span>
      </div>
    </section>
  );
}

/** 右栏：一张卡里四段——目标信息 / 最近检查 / 进度 / 最近动态，省掉三张卡的外壳与间距。 */
export function ObjectiveSidePanel({
  objective,
  activities,
  onViewChecks,
  onViewActivity,
}: {
  objective: ObjectiveSummary;
  activities: Activity[];
  onViewChecks: () => void;
  onViewActivity: () => void;
}) {
  const { t } = useTranslation();
  const closed = objective.status === "achieved" || objective.status === "cancelled";
  const metric = objective.metric;
  const check = objective.latestCheck;
  const recent = activities.slice(0, 3);
  const unit = metric?.unit ? ` ${metric.unit}` : "";
  const tone =
    objective.status === "caution" || objective.status === "off_track"
      ? "tone-fill-amber"
      : objective.status === "achieved"
        ? "tone-fill-green"
        : "";

  return (
    <section className="card side-panel">
      <section className="side-panel__section">
        <div className="side-card__head">
          <span className="eyebrow">{t("objectives.side.overview")}</span>
        </div>
        <dl className="panel-fact">
          <dt>{t("objectives.detail.successCriteria")}</dt>
          <dd>{objective.successCriteria}</dd>
        </dl>
        <div className="panel-meta">
          <span className="criteria-person">
            <Avatar actor={objective.owner} size="sm" />
            <span>{objective.owner?.name ?? t("common.unassigned")}</span>
          </span>
          <span className="panel-meta__item">
            <em>{t("objectives.detail.cadence")}</em>
            <b>{t("objectives.detail.cadenceDays", { days: objective.checkinCadenceDays })}</b>
          </span>
          {objective.dueAt !== null && (
            <span className="panel-meta__item">
              <em>{t("objectives.dialog.fields.dueDate")}</em>
              <b>{formatDate(objective.dueAt)}</b>
            </span>
          )}
          {!closed && objective.nextCheckAt !== null && (
            <span className="panel-meta__item">
              <em>{t("objectives.detail.nextCheckLabel")}</em>
              <b>{formatDate(objective.nextCheckAt)}</b>
            </span>
          )}
          {closed && objective.closedAt !== null && (
            <span className="panel-meta__item">
              <em>{t("objectives.detail.closedDate")}</em>
              <b>{formatDate(objective.closedAt)}</b>
            </span>
          )}
        </div>
      </section>

      <section className="side-panel__section">
        <div className="side-card__head">
          <h3>{t("objectives.side.latestCheck")}</h3>
          {check ? <CheckStatusPill status={check.status} /> : null}
        </div>
        {check ? (
          <>
            <blockquote title={check.result}>{check.result}</blockquote>
            <div className="panel-check__foot">
              <span className="criteria-person">
                <Avatar actor={check.createdBy} size="sm" />
                <span>
                  {check.createdBy?.name ?? t("common.unknown")} · {formatDateTime(check.createdAt)}
                </span>
              </span>
              <button className="side-link" type="button" onClick={onViewChecks}>
                {t("objectives.side.viewAllChecks")} <Icon name="arrow-right" />
              </button>
            </div>
          </>
        ) : (
          <p className="side-card__line">{t("objectives.side.noCheck")}</p>
        )}
      </section>

      <section className="side-panel__section">
        {metric ? (
          <>
            <div className="panel-progress__head">
              <h3>{t("objectives.side.keyResult")}</h3>
              <strong className="panel-progress__num">{objective.progress.percent}%</strong>
            </div>
            <div className="panel-progress__name">{metric.name}</div>
            <div className="panel-progress__value">
              <strong>
                {metric.current}
                {unit}
              </strong>
              <span>{t("objectives.side.goalValue", { value: `${metric.target}${unit}` })}</span>
            </div>
            <ProgressBar value={objective.progress.percent} tone={tone} />
            <div className="panel-progress__meta">
              <span>{t("objectives.side.baseline", { value: `${metric.baseline}${unit}` })}</span>
              <span>
                {t("objectives.side.attainment", { percent: objective.progress.percent })}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="panel-progress__head">
              <h3>{t("objectives.side.taskProgress")}</h3>
              <strong className="panel-progress__num">{objective.progress.percent}%</strong>
            </div>
            <ProgressBar value={objective.progress.percent} />
            <div className="panel-progress__meta">
              <span>
                {t("objectives.side.completedCount", { done: objective.workCounts.done })} ·{" "}
                {t("objectives.side.totalTasks", { total: objective.workCounts.total })}
              </span>
              <span>{t("objectives.side.byTaskCount")}</span>
            </div>
          </>
        )}
      </section>

      <section className="side-panel__section">
        <div className="side-card__head">
          <h3>{t("objectives.side.recentActivity")}</h3>
          <button className="side-link" type="button" onClick={onViewActivity}>
            {t("objectives.side.viewAll")} <Icon name="arrow-right" />
          </button>
        </div>
        {recent.length === 0 ? (
          <p className="side-card__line">{t("objectives.side.noActivity")}</p>
        ) : (
          <div className="activity-mini">
            {recent.map((activity) => {
              const meta = ACTIVITY_TONES[activity.kind] ?? { tone: "slate", icon: "activity" };
              const actor = activity.actor?.name ?? t("objectives.side.system");
              const summary = activitySummaryText(activity);
              return (
                <div className="activity-mini__item" key={activity.id}>
                  <span className={`activity-ico ${meta.tone}`}>
                    <Icon name={meta.icon} />
                  </span>
                  <p title={`${actor} ${summary}`}>
                    <strong>{actor}</strong>
                    <span className="activity-mini__text">{summary}</span>
                    <small>{formatDateTime(activity.createdAt)}</small>
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </section>
  );
}
