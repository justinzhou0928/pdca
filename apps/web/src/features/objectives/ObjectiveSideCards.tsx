import type { Activity, ObjectiveSummary } from "@pdca/shared";
import { formatDate, formatDateTime } from "../../lib/format";
import { Avatar, CheckStatusPill, Icon, ProgressBar } from "../../lib/ui";

export function LatestCheckCard({
  objective,
  onViewChecks,
}: {
  objective: ObjectiveSummary;
  onViewChecks: () => void;
}) {
  const check = objective.latestCheck;
  if (!check) {
    return (
      <section className="card side-card">
        <div className="side-card__head">
          <span className="eyebrow">最近检查</span>
        </div>
        <p className="side-card__line">还没有检查。到检查日时，对照成功标准写下实际结果。</p>
      </section>
    );
  }
  const closed = objective.status === "achieved" || objective.status === "cancelled";
  return (
    <section className="card side-card">
      <div className="side-card__head">
        <span className="eyebrow">最近检查</span>
        <CheckStatusPill status={check.status} />
      </div>
      <div className="side-card__meta">
        <Avatar actor={check.createdBy} size="sm" />
        <span>
          <strong>{check.createdBy?.name ?? "未知"}</strong> · {formatDateTime(check.createdAt)}
        </span>
      </div>
      <blockquote>{check.result}</blockquote>
      <div className="side-card__foot">
        <span>{closed ? "已关闭" : "下一次检查"}</span>
        <strong>
          {closed ? formatDate(objective.closedAt) : formatDate(objective.nextCheckAt)}
        </strong>
      </div>
      <button className="side-link" type="button" onClick={onViewChecks}>
        查看全部检查 {<Icon name="arrow-right" />}
      </button>
    </section>
  );
}

export function MetricSideCard({ objective }: { objective: ObjectiveSummary }) {
  const metric = objective.metric;
  if (!metric) {
    return (
      <section className="card side-card">
        <div className="eyebrow">任务进度</div>
        <div className="metric-side__name">还没有设置关键指标</div>
        <div className="metric-side__value">
          <strong>{objective.progress.percent}%</strong>
          <span>按任务完成数计算</span>
        </div>
        <ProgressBar value={objective.progress.percent} />
        <div className="metric-side__target">
          <span>已完成 {objective.workCounts.done}</span>
          <span>共 {objective.workCounts.total} 项任务</span>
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
      <div className="eyebrow">关键结果</div>
      <div className="metric-side__name">{metric.name}</div>
      <div className="metric-side__value">
        <strong>
          {metric.current}
          {unit}
        </strong>
        <span>
          目标 {metric.target}
          {unit}
        </span>
      </div>
      <ProgressBar value={objective.progress.percent} tone={tone} />
      <div className="metric-side__target">
        <span>
          基线 {metric.baseline}
          {unit}
        </span>
        <span>完成 {objective.progress.percent}%</span>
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
  const recent = activities.slice(0, 3);
  return (
    <section className="card side-card">
      <div className="side-card__head">
        <h3>最近动态</h3>
      </div>
      {recent.length === 0 ? (
        <p className="side-card__line">还没有动态。</p>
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
                  <strong>{activity.actor?.name ?? "系统"}</strong> {activity.summary}
                  <small>{formatDateTime(activity.createdAt)}</small>
                </p>
              </div>
            );
          })}
        </div>
      )}
      <div className="side-card__foot">
        <span>评论、工时与系统事件都在这里</span>
        <button
          className="side-link"
          style={{ marginTop: 0 }}
          type="button"
          onClick={onViewActivity}
        >
          查看全部 <Icon name="arrow-right" />
        </button>
      </div>
    </section>
  );
}
