import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { CycleSteps } from "../components/CycleSteps";
import { ItemEditDialog } from "../components/ItemEditDialog";
import { LogForm } from "../components/LogForm";
import { LogList } from "../components/LogList";
import { ReviewForm } from "../components/ReviewForm";
import { formatDue, formatTime } from "../lib/format";
import { OUTCOME_TEXT, PRIORITY_TEXT, STATUS_TEXT } from "../lib/labels";
import { useItemActions } from "../lib/item-actions";

interface Toast {
  text: string;
  undo?: () => void;
}

/**
 * 任务详情 = 一个任务的完整戴明环。
 * 顶部固定编辑/检查/归档动作，下面 P 预期 / D 记录 / C 检查 / A 改进四段展开。
 */
export function ItemDetailPage() {
  const params = useParams<{ id: string }>();
  const itemId = Number(params.id ?? "");
  const validId = Number.isInteger(itemId) && itemId > 0;
  const navigate = useNavigate();
  const location = useLocation();
  const [actionError, setActionError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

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

  useEffect(() => {
    if (!detail.data) return;
    const target = location.hash === "#check" ? "check" : location.hash === "#log" ? "log" : null;
    if (target) {
      document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [detail.data, location.hash]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (!validId) {
    return (
      <div className="page">
        <p className="state-text">事项不存在。</p>
        <Link to="/" className="back">返回今日</Link>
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
        <Link to="/" className="back">返回今日</Link>
      </div>
    );
  }

  const item = detail.data;
  const due = formatDue(item.dueAt);
  const archived = item.archivedAt !== null;
  const current = archived ? -1 : item.status === "plan" ? 0 : item.status === "doing" ? 1 : 3;

  const reviewDisabledHint = archived
    ? "已归档事项不可检查。"
    : item.status === "plan"
      ? "需先开始执行，再提交检查。"
      : item.status === "done"
        ? "事项已完成，无需再次检查。"
        : undefined;

  const sectionClass = (index: number): string =>
    index === current ? "cycle-section cycle-section--on" : "cycle-section";

  function goBack(): void {
    if (window.history.length > 1) navigate(-1);
    else navigate("/items");
  }

  return (
    <div className="page page--detail">
      <button type="button" className="back back--button" onClick={goBack}>
        ← 返回
      </button>

      <header className="item-head">
        <h1 className="item-head__title">{item.title}</h1>

        <div className="item-head__meta">
          <span>{STATUS_TEXT[item.status]}</span>
          <span>优先级 {PRIORITY_TEXT[item.priority]}</span>
          <span className={due.overdue ? "due due--late" : "due"}>{due.text}</span>
          <span className="mono">创建于 {formatTime(item.createdAt)}</span>
          {item.carriedFromItemId !== null && (
            <span className="mono">
              承接自 <Link to={`/items/${item.carriedFromItemId}`}>#{item.carriedFromItemId}</Link>
            </span>
          )}
          {item.tags.length > 0 && (
            <span className="tags">{item.tags.map((tag) => `#${tag}`).join("  ")}</span>
          )}
          {archived && <span>已归档</span>}
        </div>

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
          {item.status === "doing" && !archived && (
            <a className="btn btn--solid" href="#check">
              去检查
            </a>
          )}
          {!archived && item.status !== "done" && (
            <details className="more-menu">
              <summary className="btn btn--line">更多</summary>
              <div className="more-menu__list">
                <button
                  type="button"
                  onClick={(event) => {
                    event.currentTarget.closest("details")?.removeAttribute("open");
                    setEditOpen(true);
                  }}
                >
                  编辑事项
                </button>
                <button
                  type="button"
                  className="more-menu__danger"
                  disabled={archiveMutation.isPending}
                  onClick={(event) => {
                    event.currentTarget.closest("details")?.removeAttribute("open");
                    archiveMutation.mutate(undefined, {
                      onSuccess: () =>
                        setToast({
                          text: "已归档",
                          undo: () =>
                            restoreMutation.mutate(undefined, {
                              onSuccess: () => setToast({ text: "已恢复" }),
                            }),
                        }),
                    });
                  }}
                >
                  {archiveMutation.isPending ? "归档中…" : "归档"}
                </button>
              </div>
            </details>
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
          {item.status === "done" && !archived && (
            <span className="item-head__sealed">已完成 · 已封存</span>
          )}
        </div>

        {actionError && <p className="error">{actionError}</p>}
      </header>

      <CycleSteps current={current} />

      <section className={sectionClass(0)}>
        <header className="cycle-section__head">
          <span className="cycle-section__letter">P</span>
          <h2 className="cycle-section__title">预期结果</h2>
        </header>
        <div className="cycle-section__body">
          {item.goal ? (
            <p className="goal-text">{item.goal}</p>
          ) : (
            <p className="section__empty">未填写预期结果。可在“编辑”里补充完成标准。</p>
          )}
        </div>
      </section>

      <section className={sectionClass(1)} id="log">
        <header className="cycle-section__head">
          <span className="cycle-section__letter">D</span>
          <h2 className="cycle-section__title">执行记录</h2>
          <span className="cycle-section__count">{String(item.logs.length).padStart(2, "0")}</span>
        </header>
        <div className="cycle-section__body">
          {archived ? (
            <p className="section__empty">已归档，执行记录已封存。</p>
          ) : item.status === "doing" ? (
            <LogForm itemId={item.id} />
          ) : item.status === "plan" ? (
            <p className="section__empty">事项开始执行后方可添加执行记录。</p>
          ) : (
            <p className="section__empty">事项已完成，执行记录已封存。</p>
          )}

          <LogList
            itemId={item.id}
            logs={item.logs}
            editable={!archived && item.status === "doing"}
          />
        </div>
      </section>

      <section className={sectionClass(2)} id="check">
        <header className="cycle-section__head">
          <span className="cycle-section__letter">C</span>
          <h2 className="cycle-section__title">检查</h2>
          {due.overdue && item.status === "doing" && !archived && (
            <span className="flag">已逾期，待检查</span>
          )}
          <span className="cycle-section__count">{String(item.reviews.length).padStart(2, "0")}</span>
        </header>
        <div className="cycle-section__body">
          <div className="check-target">
            <span className="check-target__label">预期结果</span>
            <p>{item.goal ?? "未填写预期结果"}</p>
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
                  {review.gap && (<p><strong>偏差：</strong>{review.gap}</p>)}
                  {review.evidence && (<p><strong>实际结果：</strong>{review.evidence}</p>)}
                  {review.reason && (<p><strong>原因：</strong>{review.reason}</p>)}
                  {review.nextAction && (<p><strong>下一步：</strong>{review.nextAction}</p>)}
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className={sectionClass(3)}>
        <header className="cycle-section__head">
          <span className="cycle-section__letter">A</span>
          <h2 className="cycle-section__title">改进项</h2>
          <span className="cycle-section__count">{String(item.actions.length).padStart(2, "0")}</span>
        </header>
        <div className="cycle-section__body">
          {item.actions.length === 0 ? (
            <p className="section__empty">
              检查中记录的“经验/下一步”会汇总到这里，可转为新事项。
            </p>
          ) : (
            item.actions.map((action) => (
              <div key={action.id} className="action-row">
                <span>{action.content}</span>
                <span className="action-row__state">
                  {action.convertedToItemId === null ? "待转换" : "已转为事项"}
                </span>
              </div>
            ))
          )}
        </div>
      </section>

      {editOpen && <ItemEditDialog item={item} onClose={() => setEditOpen(false)} />}

      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              className="btn btn--text"
              onClick={() => {
                const undo = toast.undo;
                setToast(null);
                undo?.();
              }}
            >
              撤销
            </button>
          )}
          <button type="button" className="btn btn--text" onClick={() => setToast(null)}>
            关闭
          </button>
        </div>
      )}
    </div>
  );
}
