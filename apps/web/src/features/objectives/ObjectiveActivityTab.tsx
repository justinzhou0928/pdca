import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  Activity,
  ActivityKind,
  Comment,
  ObjectiveActivityPage,
  ObjectiveSummary,
} from "@pdca/shared";
import { ApiError, objectivesApi } from "../../api/client";
import { invalidateObjectiveViews } from "../../lib/cache";
import { formatDate, formatDateTime } from "../../lib/format";
import { useProject } from "../../lib/project";
import { useToast } from "../../lib/toast";
import { Avatar, Icon } from "../../lib/ui";
import { MetricSideCard } from "./ObjectiveSideCards";

type Filter = "all" | "comment" | "worklog" | "checkin";

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: "all", label: "全部" },
  { value: "comment", label: "评论" },
  { value: "worklog", label: "工时" },
  { value: "checkin", label: "检查" },
];

function activityMeta(kind: ActivityKind): { tone: string; icon: string; label: string } {
  if (kind.startsWith("check_in.") || kind === "objective.closed")
    return { tone: "green", icon: "check-circle", label: "检查" };
  if (kind === "worklog.created") return { tone: "amber", icon: "clock", label: "工时" };
  if (kind === "comment.created") return { tone: "indigo", icon: "message", label: "评论" };
  if (kind.startsWith("work_item.")) return { tone: "slate", icon: "tasks", label: "任务" };
  return { tone: "indigo", icon: "target", label: "目标" };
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
  const meta = activityMeta(activity.kind);
  return (
    <div className="activity-entry">
      <span className={`activity-ico ${meta.tone}`}>
        <Icon name={meta.icon} />
      </span>
      <div className="activity-entry__main">
        <div className="activity-entry__top">
          <strong>{activity.actor?.name ?? "系统"}</strong>
          <span className={`tag tone-${meta.tone}`}>{meta.label}</span>
          <span>{formatDateTime(activity.createdAt)}</span>
        </div>
        <p>{activity.summary}</p>
        {activity.detail && <span className="activity-entry__sub">{activity.detail}</span>}
      </div>
    </div>
  );
}

function CommentRow({ comment }: { comment: Comment }) {
  return (
    <div className="comment-entry">
      <Avatar actor={comment.author} size="sm" />
      <div className="comment-entry__body">
        <div className="comment-entry__top">
          <strong>{comment.author?.name ?? "未知"}</strong>
          <span className="tag">评论</span>
          <span>{formatDateTime(comment.createdAt)}</span>
          {comment.updatedAt !== comment.createdAt && <span>· 已编辑</span>}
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
  const queryClient = useQueryClient();
  const toast = useToast();
  const { currentProject } = useProject();
  const projectId = currentProject?.id;
  const [filter, setFilter] = useState<Filter>("all");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);

  const addComment = useMutation({
    mutationFn: (commentBody: string) => {
      if (!projectId) throw new Error("请选择项目");
      return objectivesApi.addComment(projectId, objective.id, commentBody);
    },
    onSuccess: async (_comment, submittedBody) => {
      // 只清空刚刚提交的那份内容；提交期间继续输入的新内容必须保留。
      setBody((current) => (current === submittedBody ? "" : current));
      setError(null);
      if (projectId) await invalidateObjectiveViews(queryClient, projectId, objective.id);
      toast.showToast("评论已发表");
    },
    onError: (cause) => {
      setError(cause instanceof ApiError ? cause.message : "发表评论失败");
    },
  });

  if (isLoading) return <div className="card empty-panel">正在载入动态…</div>;
  if (!data) return <div className="card empty-panel">还没有动态。</div>;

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
      setError("评论不能为空");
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
                {item.label}
              </button>
            ))}
            <span className="filter-note">
              <Icon name="activity" /> 系统事件自动生成
            </span>
          </div>
          <div className="activity-list">
            {entries.length === 0 ? (
              <div className="empty-hint">这里还没有这一类动态。</div>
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
                aria-label="发表评论"
                placeholder="写一条进展、问题或讨论。系统事件会自动记录在 Timeline 里。"
                value={body}
                onChange={(event) => setBody(event.target.value)}
              />
              <div className="comment-composer__foot">
                <span>评论是人的叙述；任务状态变化会自动进入动态。</span>
                <button
                  className="btn btn--primary btn--small"
                  type="submit"
                  disabled={addComment.isPending || !body.trim()}
                >
                  <Icon name="send" /> {addComment.isPending ? "发送中…" : "发表评论"}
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
            <h3>目标上下文</h3>
          </div>
          <div className="context-list">
            <div className="context-row">
              <span>所属项目</span>
              <strong>{currentProject?.name ?? "—"}</strong>
            </div>
            <div className="context-row">
              <span>创建时间</span>
              <strong>{formatDate(objective.createdAt)}</strong>
            </div>
            <div className="context-row">
              <span>截止时间</span>
              <strong>{formatDate(objective.dueAt)}</strong>
            </div>
          </div>
          <div className="context-people">
            <div className="context-person">
              <Avatar actor={objective.owner} size="sm" />
              <span>
                {objective.owner?.name ?? "未分配"}
                <small>负责人</small>
              </span>
            </div>
            <div className="context-person">
              <Avatar actor={objective.reviewer} size="sm" />
              <span>
                {objective.reviewer?.name ?? "未设置"}
                <small>审核人</small>
              </span>
            </div>
          </div>
        </section>
      </aside>
    </div>
  );
}
