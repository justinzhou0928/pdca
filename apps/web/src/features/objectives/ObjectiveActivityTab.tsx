import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type {
  Activity,
  ActivityKind,
  Comment,
  ObjectiveActivityPage,
  ObjectiveSummary,
} from "@pdca/shared";
import { ApiError, objectivesApi } from "../../api/client";
import { activitySummaryText } from "../../lib/activity";
import { invalidateObjectiveViews } from "../../lib/cache";
import { formatDate, formatDateTime } from "../../lib/format";
import { useProject } from "../../lib/project";
import { useToast } from "../../lib/toast";
import { Avatar, Icon } from "../../lib/ui";
import { MetricSideCard } from "./ObjectiveSideCards";

type Filter = "all" | "comment" | "worklog" | "checkin";

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: "all", label: "objectives.activity.titleAll" },
  { value: "comment", label: "objectives.activity.titleComment" },
  { value: "worklog", label: "objectives.activity.titleWorklog" },
  { value: "checkin", label: "objectives.activity.titleCheckin" },
];

function activityMeta(kind: ActivityKind): { tone: string; icon: string; label: string } {
  if (kind.startsWith("check_in.") || kind === "objective.closed")
    return { tone: "green", icon: "check-circle", label: "objectives.activity.meta.check" };
  if (kind === "worklog.created")
    return { tone: "amber", icon: "clock", label: "objectives.activity.meta.worklog" };
  if (kind === "comment.created")
    return { tone: "indigo", icon: "message", label: "objectives.activity.meta.comment" };
  if (kind.startsWith("work_item."))
    return { tone: "slate", icon: "tasks", label: "objectives.activity.meta.task" };
  return { tone: "indigo", icon: "target", label: "objectives.activity.meta.objective" };
}

type Entry =
  | { key: string; time: number; type: "comment"; comment: Comment }
  | { key: string; time: number; type: "activity"; activity: Activity };

function matchesFilter(entry: Entry, filter: Filter): boolean {
  if (filter === "all") return true;
  if (filter === "comment") return entry.type === "comment";
  if (entry.type !== "activity") return false;
  if (filter === "worklog") return entry.activity.kind === "worklog.created";
  return entry.activity.kind.startsWith("check_in.") || entry.activity.kind === "objective.closed";
}

function ActivityRow({ activity }: { activity: Activity }) {
  const { t } = useTranslation();
  const meta = activityMeta(activity.kind);
  return (
    <div className="activity-entry">
      <span className={`activity-ico ${meta.tone}`}>
        <Icon name={meta.icon} />
      </span>
      <div className="activity-entry__main">
        <div className="activity-entry__top">
          <strong>{activity.actor?.name ?? t("objectives.activity.system")}</strong>
          <span className={`tag tone-${meta.tone}`}>{t(meta.label)}</span>
          <span>{formatDateTime(activity.createdAt)}</span>
        </div>
        <p>{activitySummaryText(activity)}</p>
        {activity.detail && <span className="activity-entry__sub">{activity.detail}</span>}
      </div>
    </div>
  );
}

function CommentRow({ comment }: { comment: Comment }) {
  const { t } = useTranslation();
  return (
    <div className="comment-entry">
      <Avatar actor={comment.author} size="sm" />
      <div className="comment-entry__body">
        <div className="comment-entry__top">
          <strong>{comment.author?.name ?? t("common.unknown")}</strong>
          <span className="tag">{t("objectives.activity.meta.comment")}</span>
          <span>{formatDateTime(comment.createdAt)}</span>
          {comment.updatedAt !== comment.createdAt && (
            <span>{t("objectives.activity.edited")}</span>
          )}
        </div>
        <p>{comment.body}</p>
      </div>
    </div>
  );
}

export function ObjectiveActivityTab({
  objective,
  data,
  isLoading,
  canComment,
}: {
  objective: ObjectiveSummary;
  data: ObjectiveActivityPage | undefined;
  isLoading: boolean;
  canComment: boolean;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { currentProject } = useProject();
  const projectId = currentProject?.id;
  const [filter, setFilter] = useState<Filter>("all");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);

  const addComment = useMutation({
    mutationFn: (commentBody: string) => {
      if (!projectId) throw new Error(t("objectives.checkin.error.projectRequired"));
      return objectivesApi.addComment(projectId, objective.id, commentBody);
    },
    onSuccess: async (_comment, submittedBody) => {
      // 只清空刚刚提交的那份内容；提交期间继续输入的新内容必须保留。
      setBody((current) => (current === submittedBody ? "" : current));
      setError(null);
      if (projectId) await invalidateObjectiveViews(queryClient, projectId, objective.id);
      toast.showToast(t("objectives.activity.posted"));
    },
    onError: (cause) => {
      setError(cause instanceof ApiError ? cause.message : t("objectives.activity.mutationFailed"));
    },
  });

  if (isLoading) {
    return <div className="card empty-panel">{t("objectives.activity.loading")}</div>;
  }
  if (!data) return <div className="card empty-panel">{t("objectives.activity.noData")}</div>;

  const entries: Entry[] = [
    ...data.comments.map(
      (comment): Entry => ({
        key: `comment-${comment.id}`,
        time: comment.createdAt,
        type: "comment",
        comment,
      }),
    ),
    ...data.activities.map(
      (activity): Entry => ({
        key: `activity-${activity.id}`,
        time: activity.createdAt,
        type: "activity",
        activity,
      }),
    ),
  ]
    .sort((a, b) => b.time - a.time)
    .filter((entry) => matchesFilter(entry, filter));

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (!body.trim()) {
      setError(t("objectives.activity.commentRequired"));
      return;
    }
    addComment.mutate(body);
  }

  return (
    <div className="detail-grid">
      <div className="main-column">
        <section className="card activity-card">
          <div className="activity-filter">
            {FILTERS.map((item) => (
              <button
                key={item.value}
                type="button"
                className={`filter-chip${filter === item.value ? " is-active" : ""}`}
                onClick={() => setFilter(item.value)}
              >
                {t(item.label)}
              </button>
            ))}
            <span className="filter-note">
              <Icon name="activity" /> {t("objectives.activity.systemEvents")}
            </span>
          </div>
          <div className="activity-list">
            {entries.length === 0 ? (
              <div className="empty-hint">{t("objectives.activity.emptyFilter")}</div>
            ) : (
              entries.map((entry) =>
                entry.type === "comment" ? (
                  <CommentRow key={entry.key} comment={entry.comment} />
                ) : (
                  <ActivityRow key={entry.key} activity={entry.activity} />
                ),
              )
            )}
          </div>
          {canComment && (
            <form className="comment-composer" onSubmit={submit}>
              {error && <div className="inline-error">{error}</div>}
              <textarea
                className="textarea"
                rows={2}
                aria-label={t("objectives.activity.send")}
                placeholder={t("objectives.activity.placeholder")}
                value={body}
                onChange={(event) => setBody(event.target.value)}
              />
              <div className="comment-composer__foot">
                <span>{t("objectives.activity.note")}</span>
                <button
                  className="btn btn--primary btn--small"
                  type="submit"
                  disabled={addComment.isPending || !body.trim()}
                >
                  <Icon name="send" />{" "}
                  {addComment.isPending
                    ? t("objectives.activity.sending")
                    : t("objectives.activity.send")}
                </button>
              </div>
            </form>
          )}
        </section>
      </div>
      <aside className="side-stack">
        <MetricSideCard objective={objective} />
        <section className="card side-card">
          <div className="side-card__head">
            <h3>{t("objectives.activity.context.title")}</h3>
          </div>
          <div className="context-list">
            <div className="context-row">
              <span>{t("objectives.activity.context.project")}</span>
              <strong>{currentProject?.name ?? "—"}</strong>
            </div>
            <div className="context-row">
              <span>{t("objectives.activity.context.created")}</span>
              <strong>{formatDate(objective.createdAt)}</strong>
            </div>
            <div className="context-row">
              <span>{t("objectives.activity.context.due")}</span>
              <strong>{formatDate(objective.dueAt)}</strong>
            </div>
          </div>
          <div className="context-people">
            <div className="context-person">
              <Avatar actor={objective.owner} size="sm" />
              <span>
                {objective.owner?.name ?? t("common.unassigned")}
                <small>{t("objectives.detail.owner")}</small>
              </span>
            </div>
          </div>
        </section>
      </aside>
    </div>
  );
}
