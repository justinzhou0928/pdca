import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import type { ObjectiveSummary } from "@pdca/shared";
import { dashboardApi, objectivesApi } from "../../api/client";
import { formatDate, formatShortDate, WORK_STATUS } from "../../lib/format";
import { useProject } from "../../lib/project";
import { Avatar, ErrorPanel, Icon, Loading, StatusPill } from "../../lib/ui";
import { CheckInDrawer } from "../objectives/CheckInDrawer";

export function TodayPage() {
  const { currentProject, can } = useProject();
  const projectId = currentProject?.id;
  const navigate = useNavigate();
  const [checking, setChecking] = useState<ObjectiveSummary | null>(null);

  const todayQuery = useQuery({
    queryKey: ["dashboard", "today", projectId],
    queryFn: dashboardApi.today,
    enabled: Boolean(projectId),
  });
  const objectivesQuery = useQuery({
    queryKey: ["objectives", projectId],
    queryFn: () => objectivesApi.list(),
    enabled: Boolean(projectId),
  });

  if (todayQuery.isPending) return <Loading />;
  if (todayQuery.isError) {
    return <ErrorPanel message={`今日视图加载失败：${todayQuery.error.message}`} onRetry={() => void todayQuery.refetch()} />;
  }

  const data = todayQuery.data;
  const objectiveTitles = new Map((objectivesQuery.data ?? []).map((item) => [item.id, item.title]));
  const doingCount = data.workItems.filter((item) => item.status === "doing").length;
  const date = dayjs().format("M月D日 dddd");

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <div className="eyebrow today-date">今日 · {date}</div>
          <h1>今天，把重要的事往前推一步</h1>
          <p className="page-subtitle">
            {data.workItems.length} 项任务待推进，{data.checkIns.length} 个目标等你检查。先从最需要判断的那一个开始。
          </p>
        </div>
        <div className="heading-actions">
          <Link className="btn btn--primary" to="/objectives"><Icon name="plus" /> 新建目标</Link>
        </div>
      </div>

      <div className="stat-row">
        <div className="card stat-card">
          <span className="stat-card__icon tone-indigo"><Icon name="activity" /></span>
          <div className="stat-card__copy"><span>今天要推进</span><strong>{data.workItems.length}<small>项任务</small></strong></div>
        </div>
        <div className="card stat-card">
          <span className="stat-card__icon tone-green"><Icon name="tasks" /></span>
          <div className="stat-card__copy"><span>其中进行中</span><strong>{doingCount}<small>项任务</small></strong></div>
        </div>
        <div className="card stat-card">
          <span className="stat-card__icon tone-amber"><Icon name="clock" /></span>
          <div className="stat-card__copy"><span>等你检查</span><strong>{data.checkIns.length}<small>个目标</small></strong></div>
        </div>
      </div>

      <div className="today-grid">
          <section className="card review-card today-tasks">
            <div className="card-heading">
              <div><h2>今天要推进</h2><p>进行中的任务，以及临近截止的待办。</p></div>
              <Link className="side-link" style={{ marginTop: 4 }} to="/tasks">查看全部任务 <Icon name="arrow-right" /></Link>
            </div>
            {data.workItems.length === 0 ? (
              <div className="empty-panel"><strong>今天没有要推进的任务</strong>可以添加一个任务，或者先创建一个目标。</div>
            ) : (
              <div className="today-list">
                {data.workItems.map((item) => {
                  const objectiveTitle = item.objectiveId ? objectiveTitles.get(item.objectiveId) : null;
                  const status = WORK_STATUS[item.status];
                  return (
                    <div
                      className="today-row"
                      key={item.id}
                      role="button"
                      tabIndex={item.objectiveId ? 0 : -1}
                      onClick={() => item.objectiveId && navigate(`/objectives/${item.objectiveId}`)}
                    >
                      <span className={`task-check task-check--${item.status === "doing" ? "doing" : item.status === "done" ? "done" : "todo"}`}>
                        {item.status === "doing" && <span style={{ width: 5, height: 5, borderRadius: "50%", background: "currentColor" }} />}
                        {item.status === "done" && <Icon name="check" />}
                      </span>
                      <div className="today-row__main">
                        <strong>{item.title}</strong>
                        <small>
                          {objectiveTitle ? <><Icon name="target" /> {objectiveTitle}</> : <><Icon name="tasks" /> 独立任务</>}
                        </small>
                      </div>
                      <span className={`task-status-select task-status-select--${item.status}`} style={{ cursor: "default" }}>{status.label}</span>
                      <span className="today-tag">{item.dueAt ? formatShortDate(item.dueAt) : "—"}</span>
                      <Avatar actor={item.owner} size="sm" />
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="card review-card today-checks">
            <div className="card-heading">
              <div><h2>等你检查</h2><p>检查到期时，在这里提醒你。</p></div>
              <Link className="side-link" style={{ marginTop: 4 }} to="/weekly">查看周检查 <Icon name="arrow-right" /></Link>
            </div>
            {data.checkIns.length === 0 ? (
              <div className="empty-panel"><strong>暂时没有待检查的目标</strong>下一次检查到期时，这里会出现。</div>
            ) : (
              <div className="review-list">
                {data.checkIns.map((objective) => (
                  <div className="review-row" key={objective.id}>
                    <div className="review-row__main">
                      <div className="review-row__title">
                        <StatusPill status={objective.status} />
                        <Link to={`/objectives/${objective.id}`}><h3>{objective.title}</h3></Link>
                      </div>
                      <p className="review-row__desc">
                        {objective.latestCheck?.result ?? objective.successCriteria}
                      </p>
                    </div>
                    <div className="review-row__action">
                      <span className="review-due is-now">{formatDate(objective.nextCheckAt)} 检查</span>
                      {can("objective:checkin") && (
                        <button className="btn btn--primary btn--small" type="button" onClick={() => setChecking(objective)}>
                          写检查
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

        <aside className="side-stack today-aside">
          <section className="card tip-card">
            <h3>把今天过成一个小闭环</h3>
            <p>推进一项任务，写一条进展，到了检查日就对照成功标准。不需要每天都写很多，只要每一步都有依据。</p>
          </section>
          <section className="card side-card">
            <div className="side-card__head"><h3>本周聚焦</h3></div>
            {objectivesQuery.data?.filter((item) => ["on_track", "caution", "off_track"].includes(item.status)).slice(0, 3).map((objective) => (
              <Link key={objective.id} to={`/objectives/${objective.id}`} className="side-link" style={{ display: "flex", marginTop: 10 }}>
                <span style={{ flex: 1, color: "var(--muted)", fontWeight: 500 }}>{objective.title}</span>
                <Icon name="arrow-right" />
              </Link>
            ))}
          </section>
        </aside>
      </div>

      {checking && <CheckInDrawer objective={checking} onClose={() => setChecking(null)} />}
    </div>
  );
}
