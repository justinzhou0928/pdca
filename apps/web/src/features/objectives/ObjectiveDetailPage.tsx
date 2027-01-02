import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { objectivesApi, ApiError } from "../../api/client";
import { invalidateObjectiveViews } from "../../lib/cache";
import { formatDate, OBJECTIVE_PRIORITY } from "../../lib/format";
import { useProject } from "../../lib/project";
import { useToast } from "../../lib/toast";
import { Avatar, ErrorPanel, Icon, Loading, ProgressBar, StatusPill } from "../../lib/ui";
import { TaskTree } from "../work/TaskTree";
import { WorkBoard } from "../work/WorkBoard";
import { defaultWorkView, type WorkView } from "../work/workBoard";
import { ObjectiveDialog } from "./ObjectiveDialog";
import { CheckInDrawer } from "./CheckInDrawer";
import { ObjectiveActivityTab } from "./ObjectiveActivityTab";
import { ObjectiveChecksTab } from "./ObjectiveChecksTab";
import { LatestCheckCard, MetricSideCard, RecentActivityCard } from "./ObjectiveSideCards";

type Tab = "tasks" | "checks" | "activity";

function isTab(value: string | null): value is Tab {
  return value === "tasks" || value === "checks" || value === "activity";
}

/** 白板 / 稿纸的选择按目标记在本机；没记过就按任务数用默认值。 */
function readWorkView(objectiveId: number): WorkView | null {
  try {
    const raw = window.localStorage.getItem(`pdca.work.view.${objectiveId}`);
    return raw === "board" || raw === "list" ? raw : null;
  } catch {
    return null;
  }
}

export function ObjectiveDetailPage() {
  const { t } = useTranslation();
  const params = useParams<{ id: string }>();
  const objectiveId = Number(params.id ?? "");
  const validId = Number.isInteger(objectiveId) && objectiveId > 0;
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const tab: Tab = isTab(tabParam) ? tabParam : "tasks";
  const { currentProject, can } = useProject();
  const projectId = currentProject?.id;
  const queryClient = useQueryClient();
  const toast = useToast();
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [viewChoice, setViewChoice] = useState<{ objectiveId: number; view: WorkView } | null>(
    null,
  );

  const objectiveQuery = useQuery({
    queryKey: ["objective", objectiveId, projectId],
    queryFn: () => objectivesApi.get(projectId!, objectiveId),
    enabled: validId && Boolean(projectId),
  });
  const workTreeQuery = useQuery({
    queryKey: ["objective-work-items", objectiveId, projectId],
    queryFn: () => objectivesApi.workTree(projectId!, objectiveId),
    enabled: validId && Boolean(projectId),
  });
  const checksQuery = useQuery({
    queryKey: ["objective-check-ins", objectiveId, projectId],
    queryFn: () => objectivesApi.checkIns(projectId!, objectiveId),
    enabled: validId && Boolean(projectId),
  });
  const activityQuery = useQuery({
    queryKey: ["objective-activity", objectiveId, projectId],
    queryFn: () => objectivesApi.activity(projectId!, objectiveId),
    enabled: validId && Boolean(projectId),
  });

  const reopen = useMutation({
    mutationFn: () => {
      if (!projectId) throw new Error(t("objectives.checkin.error.projectRequired"));
      return objectivesApi.reopen(projectId, objectiveId);
    },
    onSuccess: async () => {
      if (projectId) await invalidateObjectiveViews(queryClient, projectId, objectiveId);
      toast.showToast(t("objectives.detail.reopened"));
    },
    onError: (cause) =>
      toast.showToast(
        cause instanceof ApiError ? cause.message : t("objectives.detail.reopenFailed"),
      ),
  });

  if (!validId) {
    return (
      <div className="page">
        <div className="card empty-panel">
          <strong>{t("objectives.detail.notFound")}</strong>
          <Link to="/objectives">{t("objectives.detail.backToObjectives")}</Link>
        </div>
      </div>
    );
  }
  if (objectiveQuery.isPending) return <Loading />;
  if (objectiveQuery.isError) {
    return (
      <ErrorPanel
        message={t("objectives.detail.loadFailed", { message: objectiveQuery.error.message })}
        onRetry={() => void objectiveQuery.refetch()}
      />
    );
  }

  const objective = objectiveQuery.data;
  const closed = objective.status === "achieved" || objective.status === "cancelled";
  const taskDone = objective.workCounts.done;
  const taskTotal = objective.workCounts.total;
  const taskPercent = taskTotal > 0 ? Math.round((taskDone / taskTotal) * 100) : 0;
  const activityCount = activityQuery.data
    ? activityQuery.data.comments.length + activityQuery.data.activities.length
    : 0;
  const metric = objective.metric;
  const storedView =
    viewChoice?.objectiveId === objectiveId ? viewChoice.view : readWorkView(objectiveId);
  const view: WorkView = storedView ?? defaultWorkView(taskTotal);

  function chooseView(next: WorkView): void {
    setViewChoice({ objectiveId, view: next });
    try {
      window.localStorage.setItem(`pdca.work.view.${objectiveId}`, next);
    } catch {
      /* 无痕模式等写不了就只在本页生效 */
    }
  }

  function setTab(next: Tab): void {
    const nextParams = new URLSearchParams(searchParams);
    if (next === "tasks") nextParams.delete("tab");
    else nextParams.set("tab", next);
    setSearchParams(nextParams);
  }

  function invalidateThis(): void {
    if (projectId) invalidateObjectiveViews(queryClient, projectId, objectiveId);
  }

  return (
    <div className="page">
      <div className="detail-topline">
        <Link className="back-button" to="/objectives">
          <Icon name="arrow-left" /> {t("objectives.detail.back")}
        </Link>
        <span>·</span>
        <span>{currentProject?.name}</span>
      </div>

      <section className="card objective-hero">
        <div className="objective-hero__head">
          <div className="objective-hero__main">
            <span className="objective-hero__icon" aria-hidden="true">
              <Icon name="target" />
            </span>
            <div className="objective-hero__copy">
              <div className="objective-hero__title-row">
                <h1>{objective.title}</h1>
                <div className="detail-tags">
                  <StatusPill status={objective.status} />
                  <span
                    className={`priority-tag priority-tag--${objective.priority}`}
                    title={OBJECTIVE_PRIORITY[objective.priority].label}
                  >
                    {OBJECTIVE_PRIORITY[objective.priority].label}
                  </span>
                </div>
              </div>
              {objective.description ? (
                <p className="objective-hero__desc">{objective.description}</p>
              ) : null}
            </div>
          </div>
          <div className="heading-actions">
            {!closed && can("objective:update") && (
              <button className="btn btn--ghost" type="button" onClick={() => setEditOpen(true)}>
                {t("objectives.detail.edit")}
              </button>
            )}
            {!closed && can("objective:checkin") && (
              <button
                className="btn btn--primary"
                type="button"
                onClick={() => setCheckInOpen(true)}
              >
                <Icon name="plus" /> {t("objectives.detail.checkIn")}
              </button>
            )}
            {closed && can("objective:reopen") && (
              <button
                className="btn"
                type="button"
                disabled={reopen.isPending}
                onClick={() => reopen.mutate()}
              >
                {reopen.isPending
                  ? t("objectives.detail.reopening")
                  : t("objectives.detail.reopen")}
              </button>
            )}
          </div>
        </div>
        <div className="objective-hero__foot">
          <div className="criteria-main">
            <span className="eyebrow">{t("objectives.detail.successCriteria")}</span>
            <p className="criteria-text">{objective.successCriteria}</p>
          </div>
          <dl className="criteria-facts">
            <div className="criteria-fact">
              <dt>{t("objectives.detail.owner")}</dt>
              <dd>
                <span className="criteria-person">
                  <Avatar actor={objective.owner} size="sm" />
                  <span>{objective.owner?.name ?? t("common.unassigned")}</span>
                </span>
              </dd>
            </div>
            <div className="criteria-fact">
              <dt>{t("objectives.detail.cadence")}</dt>
              <dd>{t("objectives.detail.cadenceDays", { days: objective.checkinCadenceDays })}</dd>
            </div>
            {objective.dueAt !== null && (
              <div className="criteria-fact">
                <dt>{t("objectives.dialog.fields.dueDate")}</dt>
                <dd>{formatDate(objective.dueAt)}</dd>
              </div>
            )}
            {!closed && objective.nextCheckAt !== null && (
              <div className="criteria-fact">
                <dt>{t("objectives.detail.nextCheckLabel")}</dt>
                <dd>{formatDate(objective.nextCheckAt)}</dd>
              </div>
            )}
            {closed && objective.closedAt !== null && (
              <div className="criteria-fact">
                <dt>{t("objectives.detail.closedDate")}</dt>
                <dd>{formatDate(objective.closedAt)}</dd>
              </div>
            )}
            {metric && (
              <>
                <div className="criteria-fact">
                  <dt>{t("objectives.detail.target")}</dt>
                  <dd>{`${metric.target}${metric.unit ? ` ${metric.unit}` : ""}`}</dd>
                </div>
                <div className="criteria-fact">
                  <dt>{t("objectives.detail.current")}</dt>
                  <dd>{`${metric.current}${metric.unit ? ` ${metric.unit}` : ""}`}</dd>
                </div>
              </>
            )}
          </dl>
        </div>
      </section>

      <div className="detail-tabs">
        <button
          className={`detail-tab${tab === "tasks" ? " is-active" : ""}`}
          type="button"
          onClick={() => setTab("tasks")}
        >
          {t("objectives.detail.tasks")}
          <span className="tab-count">{taskTotal}</span>
        </button>
        <button
          className={`detail-tab${tab === "checks" ? " is-active" : ""}`}
          type="button"
          onClick={() => setTab("checks")}
        >
          {t("objectives.detail.checks")}
          <span className="tab-count">{checksQuery.data?.length ?? 0}</span>
        </button>
        <button
          className={`detail-tab${tab === "activity" ? " is-active" : ""}`}
          type="button"
          onClick={() => setTab("activity")}
        >
          {t("objectives.detail.activity")}
          <span className="tab-count">{activityCount}</span>
        </button>
      </div>

      {tab === "tasks" && (
        <div className="detail-grid">
          <div className="main-column">
            <section className="card task-card">
              <div className="task-card__head">
                <div>
                  <div className="eyebrow">{t("objectives.detail.workBreakdown")}</div>
                  <h2>{t("objectives.detail.tasksTitle")}</h2>
                </div>
                <div className="task-card__tools">
                  <fieldset className="view-switch" aria-label={t("work.board.viewSwitch")}>
                    <button
                      type="button"
                      className={view === "board" ? "is-active" : undefined}
                      aria-pressed={view === "board"}
                      onClick={() => chooseView("board")}
                    >
                      {t("work.board.viewBoard")}
                    </button>
                    <button
                      type="button"
                      className={view === "list" ? "is-active" : undefined}
                      aria-pressed={view === "list"}
                      onClick={() => chooseView("list")}
                    >
                      {t("work.board.viewList")}
                    </button>
                  </fieldset>
                </div>
              </div>
              {view === "list" && (
                <div className="task-overall">
                  <ProgressBar value={taskPercent} />
                  <span>
                    {t("objectives.detail.taskProgress", { done: taskDone, total: taskTotal })}
                  </span>
                </div>
              )}
              {view === "board" ? (
                <WorkBoard
                  objectiveId={objective.id}
                  objectiveTitle={objective.title}
                  objectiveStatus={objective.status}
                  nodes={workTreeQuery.data ?? []}
                  canCreate={!closed && can("work_item:create")}
                  canUpdate={!closed && can("work_item:update")}
                  isLoading={workTreeQuery.isPending}
                />
              ) : (
                <TaskTree
                  objectiveId={objective.id}
                  nodes={workTreeQuery.data ?? []}
                  canCreate={!closed && can("work_item:create")}
                  canUpdate={!closed && can("work_item:update")}
                  isLoading={workTreeQuery.isPending}
                />
              )}
            </section>
          </div>
          <aside className="side-stack">
            <LatestCheckCard objective={objective} onViewChecks={() => setTab("checks")} />
            <MetricSideCard objective={objective} />
            <RecentActivityCard
              activities={activityQuery.data?.activities ?? []}
              onViewActivity={() => setTab("activity")}
            />
          </aside>
        </div>
      )}

      {tab === "checks" && (
        <ObjectiveChecksTab checks={checksQuery.data ?? []} objective={objective} />
      )}

      {tab === "activity" && (
        <ObjectiveActivityTab
          objective={objective}
          data={activityQuery.data}
          isLoading={activityQuery.isPending}
          canComment={can("objective:comment")}
        />
      )}

      {checkInOpen && (
        <CheckInDrawer
          objective={objective}
          onClose={() => setCheckInOpen(false)}
          onSubmitted={invalidateThis}
        />
      )}
      {editOpen && (
        <ObjectiveDialog
          objective={objective}
          onClose={() => setEditOpen(false)}
          onSaved={() => {
            setEditOpen(false);
            invalidateThis();
            toast.showToast(t("objectives.detail.updated"));
          }}
        />
      )}
    </div>
  );
}
