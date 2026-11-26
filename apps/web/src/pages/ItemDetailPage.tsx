import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { LogForm } from "../components/LogForm";
import { ReviewForm } from "../components/ReviewForm";
import { formatDue, formatMinutes, formatTime } from "../lib/format";
import { OUTCOME_TEXT, PRIORITY_TEXT, STATUS_TEXT } from "../lib/labels";
import { useItemActions } from "../lib/item-actions";

export function ItemDetailPage() {
  const params = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const itemId = Number(params.id ?? "");
  const validId = Number.isInteger(itemId) && itemId > 0;
  const [actionError, setActionError] = useState<string | null>(null);

  const detail = useQuery({
    queryKey: ["item", itemId],
    queryFn: () => api.item(itemId),
    enabled: validId,
  });

  const {
    start: startMutation,
    archive: archiveMutation,
    restore: restoreMutation,
  } = useItemActions({ itemId, onError: setActionError });

  if (!validId) {
    return (
      <div className="page">
        <p className="state-text">事项不存在。</p>
        <Link to="/" className="back">
          返回今日
        </Link>
      </div>
    );
  }

  if (detail.isPending) {
    return (
      <div className="page">
        <p className="state-text">正在载入事项。</p>
      </div>
    );
  }

  if (detail.isError) {
    return (
      <div className="page">
        <p className="state-text">{detail.error.message}</p>
        <Link to="/" className="back">
          返回今日
        </Link>
      </div>
    );
  }

  const item = detail.data;
  const due = formatDue(item.dueAt);
  const archived = item.archivedAt !== null;

  const reviewDisabledHint = archived
    ? "已归档事项不可检查。"
    : item.status === "plan"
      ? "先开始执行，再来检查。"
      : item.status === "done"
        ? "事项已完成，无需再次检查。"
        : undefined;

  return (
    <div className="page">
      <Link to="/" className="back">
        ← 今日
      </Link>

      <header className="item-head">
        <h1 className="item-head__title">{item.title}</h1>

        <div className="item-head__meta">
          <span>{STATUS_TEXT[item.status]}</span>
          <span>优先级 {PRIORITY_TEXT[item.priority]}</span>
          <span className={due.overdue ? "due due--late" : "due"}>{due.text}</span>
          <span className="mono">创建于 {formatTime(item.createdAt)}</span>
          {item.carriedFromItemId !== null && (
            <span className="mono">
              承接自{" "}
              <Link to={`/items/${item.carriedFromItemId}`}>#{item.carriedFromItemId}</Link>
            </span>
          )}
          {item.tags.length > 0 && (
            <span className="tags">{item.tags.map((tag) => `#${tag}`).join("  ")}</span>
          )}
          {archived && <span>已归档</span>}
        </div>

        {item.goal && (
          <div className="goal">
            <span className="goal__label">预期结果</span>
            <p>{item.goal}</p>
          </div>
        )}

        <div className="item-head__actions">
          {item.status === "plan" && !archived && (
            <button
              type="button"
              className="btn btn--solid"
              onClick={() => startMutation.mutate()}
              disabled={startMutation.isPending}
            >
              {startMutation.isPending ? "启动中" : "开始执行"}
            </button>
          )}

          {!archived && item.status !== "done" && (
            <button
              type="button"
              className="btn btn--line"
              onClick={() => archiveMutation.mutate()}
              disabled={archiveMutation.isPending}
            >
              {archiveMutation.isPending ? "归档中" : "归档"}
            </button>
          )}

          {archived && (
            <button
              type="button"
              className="btn btn--line"
              onClick={() => restoreMutation.mutate()}
              disabled={restoreMutation.isPending}
            >
              {restoreMutation.isPending ? "恢复中" : "恢复"}
            </button>
          )}
        </div>

        {actionError && <p className="error">{actionError}</p>}
      </header>

      <div className="split">
        <section className="split__col">
          <div className="block-head">
            <h2 className="block-head__title">执行记录</h2>
            <span className="block-head__count">
              {String(item.logs.length).padStart(2, "0")}
            </span>
          </div>

          {archived ? (
            <p className="section__empty">已归档，执行记录已封存。</p>
          ) : item.status === "doing" ? (
            <LogForm itemId={item.id} autoFocus={searchParams.get("log") === "1"} />
          ) : item.status === "plan" ? (
            <p className="section__empty">先开始执行，才能记录执行记录。</p>
          ) : (
            <p className="section__empty">事项已完成，执行记录已封存。</p>
          )}

          {item.logs.length === 0 ? (
            !archived && item.status !== "done" ? (
              <p className="section__empty">还没有执行记录。</p>
            ) : null
          ) : (
            <div>
              {item.logs.map((log) => (
                <article key={log.id} className="log-entry">
                  <time className="log-entry__time">{formatTime(log.createdAt)}</time>
                  <p>{log.content}</p>
                  <span className="log-entry__minutes">
                    {log.minutes !== null ? formatMinutes(log.minutes) : ""}
                  </span>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="split__col">
          <div className="block-head">
            <h2 className="block-head__title">检查</h2>
            <span className="block-head__count">
              {String(item.reviews.length).padStart(2, "0")}
            </span>
          </div>

          <ReviewForm
            item={item}
            disabled={reviewDisabledHint !== undefined}
            disabledHint={reviewDisabledHint}
          />

          {item.reviews.length > 0 && (
            <div className="review-list">
              {item.reviews.map((review) => (
                <article
                  key={review.id}
                  className={
                    review.achieved
                      ? "review-entry review-entry--met"
                      : "review-entry review-entry--unmet"
                  }
                >
                  <header className="review-entry__head">
                    <span className="review-entry__verdict">
                      {review.achieved
                        ? "达成"
                        : review.outcome
                          ? `未达成 · ${OUTCOME_TEXT[review.outcome]}`
                          : "未达成 · 处置未记录"}
                    </span>
                    <time className="review-entry__time">{formatTime(review.createdAt)}</time>
                  </header>
                  {review.gap && (
                    <p>
                      <strong>偏差：</strong>
                      {review.gap}
                    </p>
                  )}
                  {review.evidence && (
                    <p>
                      <strong>实际结果：</strong>
                      {review.evidence}
                    </p>
                  )}
                  {review.reason && (
                    <p>
                      <strong>原因：</strong>
                      {review.reason}
                    </p>
                  )}
                  {review.nextAction && (
                    <p>
                      <strong>下一步：</strong>
                      {review.nextAction}
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}

        </section>
      </div>

      {item.actions.length > 0 && (
        <section className="action-section">
          <div className="block-head">
            <h2 className="block-head__title">改进项</h2>
            <span className="block-head__count">
              {String(item.actions.length).padStart(2, "0")}
            </span>
          </div>
          <div>
            {item.actions.map((action) => (
              <div key={action.id} className="action-row">
                <span>{action.content}</span>
                <span className="action-row__state">
                  {action.convertedToItemId === null ? "待转换" : "已转为事项"}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
