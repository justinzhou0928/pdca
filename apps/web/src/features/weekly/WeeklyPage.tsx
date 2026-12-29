import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import { useTranslation } from "react-i18next";
import type { ObjectiveSummary } from "@pdca/shared";
import { dashboardApi } from "../../api/client";
import { formatDate, formatDateTime, formatShortDate } from "../../lib/format";
import { useProject } from "../../lib/project";
import { Avatar, CheckStatusPill, ErrorPanel, Icon, Loading, StatusPill } from "../../lib/ui";
import { PageHero } from "../../components/PageHero";
import { CheckInDrawer } from "../objectives/CheckInDrawer";
import { isoWeekBounds, shiftIsoWeek } from "./week-range";

export function WeeklyPage() {
  const { t } = useTranslation();
  const { currentProject, can } = useProject();
  const projectId = currentProject?.id;
  const [week, setWeek] = useState<string | undefined>(undefined);
  const [currentWeek, setCurrentWeek] = useState<string | null>(null);
  const [checking, setChecking] = useState<ObjectiveSummary | null>(null);

  const query = useQuery({
    queryKey: ["dashboard", "weekly", projectId, week ?? "current"],
    queryFn: () => dashboardApi.weekly(projectId!, week),
    enabled: Boolean(projectId),
  });

  const currentData = query.data;
  useEffect(() => {
    if (week === undefined && currentData) setCurrentWeek(currentData.week);
  }, [currentData, week]);

  if (query.isPending) return <Loading />;
  if (query.isError) {
    return (
      <ErrorPanel
        message={t("weekly.loadFailed", { message: query.error.message })}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const data = query.data;
  // Server-provided week keys and civil dates keep navigation correct when the browser
  // timezone differs from the server business timezone.
  const bounds = isoWeekBounds(data.week);
  const periodStart = bounds?.start ?? dayjs(data.period.from);
  const periodEnd = bounds?.end ?? dayjs(data.period.to);
  const previousWeek = shiftIsoWeek(data.week, -1);
  const nextWeek = shiftIsoWeek(data.week, 1);
  const currentWeekKey = currentWeek ?? data.week;
  const canGoNext = nextWeek !== null && nextWeek <= currentWeekKey;
  const isCurrentWeek = data.week === currentWeekKey;
  const waitingCount = data.pendingCheckIns.length;

  return (
    <div className="page">
      <PageHero
        icon="calendar"
        eyebrow={t("weekly.eyebrow")}
        title={t("weekly.title")}
        subtitle={t("weekly.subtitle", {
          start: formatDate(periodStart.valueOf()),
          end: formatDate(periodEnd.valueOf()),
        })}
        actions={
          <>
            <button
              className="btn"
              type="button"
              disabled={!previousWeek}
              onClick={() => previousWeek && setWeek(previousWeek)}
            >
              <Icon name="calendar" /> {t("weekly.actions.previous")}
            </button>
            <button
              className="btn"
              type="button"
              disabled={!week}
              onClick={() => setWeek(undefined)}
            >
              {t("weekly.actions.current")}
            </button>
            <button
              className="btn"
              type="button"
              disabled={!canGoNext}
              onClick={() => nextWeek && setWeek(nextWeek)}
            >
              {t("weekly.actions.next")} <Icon name="arrow-right" />
            </button>
          </>
        }
      />

      <div className="stat-row">
        <div className="card stat-card">
          <span className="stat-card__icon tone-amber">
            <Icon name="clock" />
          </span>
          <div className="stat-card__copy">
            <span>{t("weekly.stats.pending")}</span>
            <strong>
              {data.counts.pendingChecks}
              <small>{t("weekly.stats.pendingUnit")}</small>
            </strong>
          </div>
        </div>
        <div className="card stat-card">
          <span className="stat-card__icon tone-green">
            <Icon name="check-circle" />
          </span>
          <div className="stat-card__copy">
            <span>{t("weekly.stats.completed")}</span>
            <strong>
              {data.counts.completedChecks}
              <small>{t("weekly.stats.completedUnit")}</small>
            </strong>
          </div>
        </div>
        <div className="card stat-card">
          <span className="stat-card__icon tone-indigo">
            <Icon name="plus" />
          </span>
          <div className="stat-card__copy">
            <span>{t("weekly.stats.followUps")}</span>
            <strong>
              {data.counts.followUps}
              <small>{t("weekly.stats.followUpsUnit")}</small>
            </strong>
          </div>
        </div>
      </div>

      <div className="review-layout">
        <section className="card review-card weekly-pending">
          <div className="card-heading">
            <div>
              <h2>{t("weekly.pending.title")}</h2>
              <p>{t("weekly.pending.description")}</p>
            </div>
            <span className={`status-pill tone-${waitingCount > 0 ? "amber" : "green"}`}>
              {t("weekly.pending.badge", { count: waitingCount })}
            </span>
          </div>
          {waitingCount === 0 ? (
            <div className="empty-panel">
              <strong>{t("weekly.pending.emptyTitle")}</strong>
              {t("weekly.pending.emptyBody")}
            </div>
          ) : (
            <div className="review-list">
              {data.pendingCheckIns.map((objective) => (
                <div className="review-row" key={objective.id}>
                  <div className="review-row__main">
                    <div className="review-row__title">
                      <StatusPill status={objective.status} />
                      <Link to={`/objectives/${objective.id}`}>
                        <h3>{objective.title}</h3>
                      </Link>
                    </div>
                    <p className="review-row__desc">
                      {objective.latestCheck?.result ?? objective.successCriteria}
                    </p>
                    <div className="review-row__meta">
                      <Avatar
                        actor={objective.latestCheck?.createdBy ?? objective.owner}
                        size="sm"
                      />
                      <span>
                        {objective.latestCheck
                          ? t("weekly.pending.lastCheck", {
                              date: formatDateTime(objective.latestCheck.createdAt),
                            })
                          : t("weekly.pending.noCheck")}
                      </span>
                    </div>
                  </div>
                  <div className="review-row__action">
                    <span className={`review-due ${isCurrentWeek ? "is-now" : ""}`}>
                      {formatDate(objective.nextCheckAt)}
                    </span>
                    {can("objective:checkin") && (
                      <button
                        className="btn btn--primary btn--small"
                        type="button"
                        onClick={() => setChecking(objective)}
                      >
                        {t("weekly.pending.checkIn")}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card review-card weekly-completed">
          <div className="card-heading">
            <div>
              <h2>{t("weekly.completed.title")}</h2>
              <p>{t("weekly.completed.description")}</p>
            </div>
          </div>
          {data.completedCheckIns.length === 0 ? (
            <div className="empty-panel">
              <strong>{t("weekly.completed.emptyTitle")}</strong>
              {t("weekly.completed.emptyBody")}
            </div>
          ) : (
            <div className="review-note-card" style={{ paddingTop: 0 }}>
              {data.completedCheckIns.map(({ checkIn, objective }) => (
                <div className="review-note" key={checkIn.id}>
                  <div className="review-note__top">
                    <CheckStatusPill status={checkIn.status} />
                    <Link to={`/objectives/${objective.id}`}>
                      <strong>{objective.title}</strong>
                    </Link>
                    <span>
                      · {formatDateTime(checkIn.createdAt)} ·{" "}
                      {checkIn.createdBy?.name ?? t("common.unknown")}
                    </span>
                  </div>
                  <p>{checkIn.result}</p>
                  {checkIn.nextStep && (
                    <div className="review-note__next">
                      <Icon name="arrow-right" />
                      <span>{checkIn.nextStep}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <aside className="side-stack weekly-aside">
          <section className="card follow-card">
            <div className="side-card__head">
              <h3>{t("weekly.followUps.title")}</h3>
              <span className="faint" style={{ fontSize: 10 }}>
                {t("weekly.followUps.label")}
              </span>
            </div>
            <p className="side-card__line">{t("weekly.followUps.intro")}</p>
            {data.followUps.length === 0 ? (
              <p className="side-card__line" style={{ marginTop: 10 }}>
                {t("weekly.followUps.empty")}
              </p>
            ) : (
              <div style={{ marginTop: 9 }}>
                {data.followUps.map((task) => (
                  <div className="follow-item" key={task.id}>
                    <span className="task-check task-check--todo" />
                    <div className="follow-item__main">
                      {task.objectiveId ? (
                        <Link className="task-title-button" to={`/objectives/${task.objectiveId}`}>
                          {task.title}
                        </Link>
                      ) : (
                        <strong>{task.title}</strong>
                      )}
                      <small>
                        <Avatar actor={task.owner} size="sm" />
                        <span>
                          {t("weekly.followUps.meta", {
                            owner: task.owner?.name ?? t("common.unassigned"),
                            date: formatShortDate(task.dueAt),
                          })}
                        </span>
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section className="card tip-card">
            <h3>{t("weekly.tip.title")}</h3>
            <p>{t("weekly.tip.body")}</p>
          </section>
        </aside>
      </div>

      {checking && <CheckInDrawer objective={checking} onClose={() => setChecking(null)} />}
    </div>
  );
}
