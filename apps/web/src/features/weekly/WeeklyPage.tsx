import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import type { ObjectiveSummary } from "@pdca/shared";
import { dashboardApi } from "../../api/client";
import { formatDate, formatDateTime, formatShortDate } from "../../lib/format";
import { useProject } from "../../lib/project";
import { Avatar, CheckStatusPill, ErrorPanel, Icon, Loading, StatusPill } from "../../lib/ui";
import { PageHero } from "../../components/PageHero";
import { CheckInDrawer } from "../objectives/CheckInDrawer";
import { isoWeekBounds, shiftIsoWeek } from "./week-range";

export function WeeklyPage() {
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
        message={`周检查加载失败：${query.error.message}`}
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
        eyebrow="周检查 · Weekly Check-in"
        title="看看哪里需要你决定下一步"
        subtitle={`${periodStart.format("MM月DD日")} — ${periodEnd.format("MM月DD日")} · 不统计“做了多少”，先对照结果，然后决定继续、调整还是收口。`}
        actions={
          <>
            <button
              className="btn"
              type="button"
              disabled={!previousWeek}
              onClick={() => previousWeek && setWeek(previousWeek)}
            >
              <Icon name="calendar" /> 上一周
            </button>
            <button
              className="btn"
              type="button"
              disabled={!week}
              onClick={() => setWeek(undefined)}
            >
              本周
            </button>
            <button
              className="btn"
              type="button"
              disabled={!canGoNext}
              onClick={() => nextWeek && setWeek(nextWeek)}
            >
              下一周 <Icon name="arrow-right" />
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
            <span>等你检查</span>
            <strong>
              {data.counts.pendingChecks}
              <small>个目标</small>
            </strong>
          </div>
        </div>
        <div className="card stat-card">
          <span className="stat-card__icon tone-green">
            <Icon name="check-circle" />
          </span>
          <div className="stat-card__copy">
            <span>本周已完成检查</span>
            <strong>
              {data.counts.completedChecks}
              <small>次</small>
            </strong>
          </div>
        </div>
        <div className="card stat-card">
          <span className="stat-card__icon tone-indigo">
            <Icon name="plus" />
          </span>
          <div className="stat-card__copy">
            <span>检查产生的后续任务</span>
            <strong>
              {data.counts.followUps}
              <small>项</small>
            </strong>
          </div>
        </div>
      </div>

      <div className="review-layout">
        <section className="card review-card weekly-pending">
          <div className="card-heading">
            <div>
              <h2>等你检查</h2>
              <p>到期或有风险的目标，优先处理。</p>
            </div>
            <span className={`status-pill tone-${waitingCount > 0 ? "amber" : "green"}`}>
              {waitingCount} 个待处理
            </span>
          </div>
          {waitingCount === 0 ? (
            <div className="empty-panel">
              <strong>这一周没有待检查的目标</strong>没有决定要做的检查，也是一种好状态。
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
                          ? `上次检查 ${formatDateTime(objective.latestCheck.createdAt)}`
                          : "还没有检查"}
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
                        写检查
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
              <h2>本周检查记录</h2>
              <p>实际结果和下一步，都会留在目标里。</p>
            </div>
          </div>
          {data.completedCheckIns.length === 0 ? (
            <div className="empty-panel">
              <strong>这一周还没有检查记录</strong>检查提交后会出现在这里。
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
                      · {formatDateTime(checkIn.createdAt)} · {checkIn.createdBy?.name ?? "未知"}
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
              <h3>检查之后</h3>
              <span className="faint" style={{ fontSize: 10 }}>
                后续任务
              </span>
            </div>
            <p className="side-card__line">
              下一步不用再维护一份“改进项”列表，它已经是一项可以推进的任务。
            </p>
            {data.followUps.length === 0 ? (
              <p className="side-card__line" style={{ marginTop: 10 }}>
                本周检查没有产生后续任务。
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
                          {task.owner?.name ?? "未分配"} · 截止 {formatShortDate(task.dueAt)}
                        </span>
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section className="card tip-card">
            <h3>检查不是汇报</h3>
            <p>
              写下实际结果，对照成功标准。然后做一个明确的决定——继续、调整、完成，或者终止。没有决定，检查就只是一段文字。
            </p>
          </section>
        </aside>
      </div>

      {checking && <CheckInDrawer objective={checking} onClose={() => setChecking(null)} />}
    </div>
  );
}
