import type { CheckIn, ObjectiveSummary } from "@pdca/shared";
import { useTranslation } from "react-i18next";
import { DECISION_LABEL, formatDateTime } from "../../lib/format";
import { Avatar, CheckStatusPill, Icon } from "../../lib/ui";
import { MetricSideCard } from "./ObjectiveSideCards";

function CheckInCard({ check, latest }: { check: CheckIn; latest: boolean }) {
  const { t } = useTranslation();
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
            <strong>{check.createdBy?.name ?? t("common.unknown")}</strong> ·{" "}
            {t("objectives.checks.by")}
          </span>
        </span>
      </div>
      <p className="checkin-result">{check.result}</p>
      <div className="checkin-field-grid">
        <div className="checkin-field">
          <span>{t("objectives.checks.snapshot")}</span>
          <p>
            {check.workTotal > 0
              ? t("objectives.checks.snapshotValue", {
                  done: check.workDone,
                  total: check.workTotal,
                })
              : t("objectives.checks.snapshotEmpty")}
          </p>
        </div>
        {check.retrospective ? (
          <div className="checkin-field">
            <span>{t("objectives.checks.retrospective")}</span>
            <p>{check.retrospective}</p>
          </div>
        ) : check.metricValue !== null ? (
          <div className="checkin-field">
            <span>{t("objectives.checks.metricValue")}</span>
            <p>{check.metricValue}</p>
          </div>
        ) : null}
      </div>
      {check.blockers && (
        <div className="checkin-field-grid">
          <div className="checkin-field">
            <span>{t("objectives.checks.blockers")}</span>
            <p>{check.blockers}</p>
          </div>
        </div>
      )}
      {check.nextStep && (
        <div className="checkin-field-grid">
          <div className="checkin-field">
            <span>{t("objectives.checks.nextStep")}</span>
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
  const { t } = useTranslation();
  return (
    <div className="detail-grid">
      <div className="main-column">
        {checks.length === 0 ? (
          <div className="card empty-panel">
            <strong>{t("objectives.checks.empty.title")}</strong>
            {t("objectives.checks.empty.body")}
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
            <h3>{t("objectives.checks.side.title")}</h3>
          </div>
          <p className="side-card__line">{t("objectives.checks.side.body")}</p>
          <div className="side-card__foot">
            <span>{t("objectives.checks.side.footLabel")}</span>
            <strong>{t("objectives.checks.side.footValue")}</strong>
          </div>
        </section>
      </aside>
    </div>
  );
}
