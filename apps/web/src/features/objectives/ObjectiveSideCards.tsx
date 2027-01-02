import type { Activity, ObjectiveSummary } from "@pdca/shared";
import { useTranslation } from "react-i18next";
import { activitySummaryText } from "../../lib/activity";
import { formatDate, formatDateTime } from "../../lib/format";
import { Avatar, CheckStatusPill, Icon, ProgressBar } from "../../lib/ui";

export function LatestCheckCard({
  objective,
  onViewChecks,
}: {
  objective: ObjectiveSummary;
  onViewChecks: () => void;
}) {
  const { t } = useTranslation();
  const check = objective.latestCheck;
  if (!check) {
    return (
      <section className="card side-card">
        <div className="side-card__head">
          <span className="eyebrow">{t("objectives.side.latestCheck")}</span>
        </div>
        <p className="side-card__line">{t("objectives.side.noCheck")}</p>
      </section>
    );
  }
  const closed = objective.status === "achieved" || objective.status === "cancelled";
  return (
    <section className="card side-card">
      <div className="side-card__head">
        <span className="eyebrow">{t("objectives.side.latestCheck")}</span>
        <CheckStatusPill status={check.status} />
      </div>
      <div className="side-card__meta">
        <Avatar actor={check.createdBy} size="sm" />
        <span>
          <strong>{check.createdBy?.name ?? t("common.unknown")}</strong> ·{" "}
          {formatDateTime(check.createdAt)}
        </span>
      </div>
      <blockquote>{check.result}</blockquote>
      <div className="side-card__foot">
        <span>{closed ? t("objectives.side.closed") : t("objectives.side.nextCheck")}</span>
        <strong>
          {closed ? formatDate(objective.closedAt) : formatDate(objective.nextCheckAt)}
        </strong>
      </div>
      <button className="side-link" type="button" onClick={onViewChecks}>
        {t("objectives.side.viewAllChecks")} {<Icon name="arrow-right" />}
      </button>
    </section>
  );
}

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

const ACTIVITY_TONES: Record<string, { tone: string; icon: string }> = {
  "comment.created": { tone: "indigo", icon: "message" },
  "worklog.created": { tone: "amber", icon: "clock" },
  "check_in.created": { tone: "green", icon: "check-circle" },
};

export function RecentActivityCard({
  activities,
  onViewActivity,
}: {
  activities: Activity[];
  onViewActivity: () => void;
}) {
  const { t } = useTranslation();
  const recent = activities.slice(0, 3);
  return (
    <section className="card side-card">
      <div className="side-card__head">
        <h3>{t("objectives.side.recentActivity")}</h3>
      </div>
      {recent.length === 0 ? (
        <p className="side-card__line">{t("objectives.side.noActivity")}</p>
      ) : (
        <div className="activity-mini">
          {recent.map((activity) => {
            const meta = ACTIVITY_TONES[activity.kind] ?? { tone: "slate", icon: "activity" };
            return (
              <div className="activity-mini__item" key={activity.id}>
                <span className={`activity-ico ${meta.tone}`}>
                  <Icon name={meta.icon} />
                </span>
                <p>
                  <strong>{activity.actor?.name ?? t("objectives.side.system")}</strong>{" "}
                  {activitySummaryText(activity)}
                  <small>{formatDateTime(activity.createdAt)}</small>
                </p>
              </div>
            );
          })}
        </div>
      )}
      <div className="side-card__foot">
        <span>{t("objectives.side.footer")}</span>
        <button
          className="side-link"
          style={{ marginTop: 0 }}
          type="button"
          onClick={onViewActivity}
        >
          {t("objectives.side.viewAll")} <Icon name="arrow-right" />
        </button>
      </div>
    </section>
  );
}

export function ObjectiveInfoCard({ objective }: { objective: ObjectiveSummary }) {
  const { t } = useTranslation();
  const closed = objective.status === "achieved" || objective.status === "cancelled";
  const metric = objective.metric;
  return (
    <section className="card side-card objective-info">
      <div className="side-card__head">
        <span className="eyebrow">{t("objectives.side.overview")}</span>
      </div>
      <dl className="objective-info__rows">
        <div className="objective-info__row objective-info__row--text">
          <dt>{t("objectives.detail.successCriteria")}</dt>
          <dd>{objective.successCriteria}</dd>
        </div>
        <div className="objective-info__row">
          <dt>{t("objectives.detail.owner")}</dt>
          <dd>
            <span className="criteria-person">
              <Avatar actor={objective.owner} size="sm" />
              <span>{objective.owner?.name ?? t("common.unassigned")}</span>
            </span>
          </dd>
        </div>
        <div className="objective-info__row">
          <dt>{t("objectives.detail.cadence")}</dt>
          <dd>{t("objectives.detail.cadenceDays", { days: objective.checkinCadenceDays })}</dd>
        </div>
        {objective.dueAt !== null && (
          <div className="objective-info__row">
            <dt>{t("objectives.dialog.fields.dueDate")}</dt>
            <dd>{formatDate(objective.dueAt)}</dd>
          </div>
        )}
        {!closed && objective.nextCheckAt !== null && (
          <div className="objective-info__row">
            <dt>{t("objectives.detail.nextCheckLabel")}</dt>
            <dd>{formatDate(objective.nextCheckAt)}</dd>
          </div>
        )}
        {closed && objective.closedAt !== null && (
          <div className="objective-info__row">
            <dt>{t("objectives.detail.closedDate")}</dt>
            <dd>{formatDate(objective.closedAt)}</dd>
          </div>
        )}
        {metric && (
          <>
            <div className="objective-info__row">
              <dt>{t("objectives.detail.target")}</dt>
              <dd>{`${metric.target}${metric.unit ? ` ${metric.unit}` : ""}`}</dd>
            </div>
            <div className="objective-info__row">
              <dt>{t("objectives.detail.current")}</dt>
              <dd>{`${metric.current}${metric.unit ? ` ${metric.unit}` : ""}`}</dd>
            </div>
          </>
        )}
      </dl>
    </section>
  );
}
