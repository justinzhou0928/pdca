import type { CheckIn, ObjectiveSummary } from "@pdca/shared";
import { DECISION_LABEL, formatDateTime } from "../../lib/format";
import { Avatar, CheckStatusPill, Icon } from "../../lib/ui";
import { MetricSideCard } from "./ObjectiveSideCards";

function CheckInCard({ check, latest }: { check: CheckIn; latest: boolean }) {
  return (
    <article className={`card checkin-card${latest ? " checkin-card--latest" : ""}`}>
      <div className="checkin-card__top">
        <div className="detail-tags">
          <CheckStatusPill status={check.status} />
          <span className="faint" style={{ fontSize: 10.5 }}>
            {formatDateTime(check.createdAt)}
          </span>
        </div>
        <span className="checkin-card__by">
          <Avatar actor={check.createdBy} size="sm" />
          <span>
            <strong>{check.createdBy?.name ?? "未知"}</strong> · 检查人
          </span>
        </span>
      </div>
      <p className="checkin-result">{check.result}</p>
      <div className="checkin-field-grid">
        <div className="checkin-field">
          <span>计划/任务快照</span>
          <p>
            {check.workTotal > 0
              ? `${check.workDone} / ${check.workTotal} 项任务已完成`
              : "提交检查时还没有任务"}
          </p>
        </div>
        {check.retrospective ? (
          <div className="checkin-field">
            <span>复盘</span>
            <p>{check.retrospective}</p>
          </div>
        ) : check.metricValue !== null ? (
          <div className="checkin-field">
            <span>当时指标值</span>
            <p>{check.metricValue}</p>
          </div>
        ) : null}
      </div>
      {check.blockers && (
        <div className="checkin-field-grid">
          <div className="checkin-field">
            <span>障碍 / 需要支持</span>
            <p>{check.blockers}</p>
          </div>
        </div>
      )}
      {check.nextStep && (
        <div className="checkin-field-grid">
          <div className="checkin-field">
            <span>下一步</span>
            <p>{check.nextStep}</p>
          </div>
        </div>
      )}
      <div className="checkin-decision">
        <span className="decision-badge">
          <Icon name="check" /> {DECISION_LABEL[check.decision]}
        </span>
      </div>
    </article>
  );
}

export function ObjectiveChecksTab({
  checks,
  objective,
}: {
  checks: CheckIn[];
  objective: ObjectiveSummary;
}) {
  return (
    <div className="detail-grid">
      <div className="main-column">
        {checks.length === 0 ? (
          <div className="card empty-panel">
            <strong>还没有检查</strong>
            到检查日时，对照成功标准写下实际结果，然后决定继续、调整、完成还是终止。
          </div>
        ) : (
          <div className="checkin-list">
            {checks.map((check, index) => (
              <CheckInCard key={check.id} check={check} latest={index === 0} />
            ))}
          </div>
        )}
      </div>
      <aside className="side-stack">
        <MetricSideCard objective={objective} />
        <section className="card side-card">
          <div className="side-card__head">
            <h3>检查的作用</h3>
          </div>
          <p className="side-card__line">
            检查不是汇报。先对照成功标准，写下实际结果；然后决定继续、调整、完成或终止。
          </p>
          <div className="side-card__foot">
            <span>下一步可以直接变成一个任务</span>
            <strong>不再单独建“改进项”</strong>
          </div>
        </section>
      </aside>
    </div>
  );
}
