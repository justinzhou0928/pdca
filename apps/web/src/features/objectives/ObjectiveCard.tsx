import { Link } from "react-router-dom";
import type { ObjectiveSummary } from "@pdca/shared";
import { OBJECTIVE_STATUS, formatDate } from "../../lib/format";
import { Avatar, Icon, ProgressBar, StatusPill } from "../../lib/ui";

export function ObjectiveCard({ objective }: { objective: ObjectiveSummary }) {
  const meta = OBJECTIVE_STATUS[objective.status];
  const fillTone =
    objective.status === "caution" || objective.status === "off_track"
      ? "tone-fill-amber"
      : objective.status === "achieved"
        ? "tone-fill-green"
        : "";
  const closed = objective.status === "achieved" || objective.status === "cancelled";
  const metric = objective.metric;

  return (
    <Link
      className={`card objective-card${closed ? " is-done" : ""}`}
      to={`/objectives/${objective.id}`}
      aria-label={`打开目标：${objective.title}`}
    >
      <div className="objective-card__top">
        <div className="objective-card__meta">
          <StatusPill status={objective.status} />
        </div>
        <span className="plain-tag">
          <Icon name="calendar" /> {closed ? "已关闭" : `每 ${objective.checkinCadenceDays} 天检查`}
        </span>
      </div>
      <h2>{objective.title}</h2>
      <p className="objective-desc">{objective.description || objective.successCriteria}</p>

      <div className="metric-box">
        {metric ? (
          <>
            <div className="metric-box__label">
              <span>关键结果</span>
              <strong>{metric.name}</strong>
            </div>
            <div className="metric-values">
              <strong>
                {metric.current}
                {metric.unit ? ` ${metric.unit}` : ""}
              </strong>
              <span className="arrow">→</span>
              <span className="target">
                目标 {metric.target}
                {metric.unit ? ` ${metric.unit}` : ""}
              </span>
            </div>
            <div className="metric-bar">
              <ProgressBar value={objective.progress.percent} tone={fillTone} />
              <span>已完成 {objective.progress.percent}%</span>
            </div>
          </>
        ) : (
          <>
            <div className="metric-box__label">
              <span>任务进度</span>
              <strong>没有设置关键指标</strong>
            </div>
            <div className="metric-values">
              <strong>{objective.progress.percent}%</strong>
              <span className="arrow">·</span>
              <span className="target">
                {objective.workCounts.done} / {objective.workCounts.total} 项任务已完成
              </span>
            </div>
            <div className="metric-bar">
              <ProgressBar value={objective.progress.percent} tone={fillTone} />
              <span>{closed ? meta.label : "按任务完成数"}</span>
            </div>
          </>
        )}
      </div>

      <div className="objective-card__footer">
        <span className="owner">
          <Avatar actor={objective.owner} />
          <span>{objective.owner?.name ?? "未分配"}</span>
        </span>
        <div className="fact-list">
          <span>
            <Icon name="tasks" /> {objective.workCounts.done} / {objective.workCounts.total} 任务
          </span>
          <span>
            <Icon name="clock" /> {closed ? "已关闭" : `截止 ${formatDate(objective.dueAt)}`}
          </span>
        </div>
      </div>
    </Link>
  );
}
