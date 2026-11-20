import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import type { ReviewOutcome } from "@pdca/shared";
import { api } from "../api/client";
import { formatTime } from "../lib/format";

const OUTCOME_TEXT: Record<ReviewOutcome, string> = {
  carryOver: "顺延",
  continue: "继续",
  abandon: "放弃",
};

export function WeeklyPage() {
  const query = useQuery({
    queryKey: ["dashboard", "weekly"],
    queryFn: () => api.weekly(),
  });

  if (query.isPending) {
    return (
      <div className="page">
        <p className="state-text">正在汇总本周复盘。</p>
      </div>
    );
  }

  if (query.isError) {
    return (
      <div className="page">
        <p className="state-text">本周复盘加载失败：{query.error.message}</p>
      </div>
    );
  }

  const data = query.data;
  const rate =
    data.counts.reviews === 0
      ? "无"
      : `${Math.round((data.counts.achieved / data.counts.reviews) * 100)}%`;

  return (
    <div className="page">
      <header>
        <h1 className="page__title">本周复盘</h1>
        <p className="page__note">
          {data.week} · {dayjs(data.period.from).format("MM.DD")} 至{" "}
          {dayjs(data.period.to).format("MM.DD")}
        </p>
      </header>

      <div className="ledger ledger--four">
        <div className="ledger__cell">
          <span className="ledger__value">{data.counts.planned}</span>
          <span className="ledger__label">新增计划</span>
        </div>
        <div className="ledger__cell">
          <span className="ledger__value">{data.counts.logs}</span>
          <span className="ledger__label">执行记录</span>
        </div>
        <div className="ledger__cell">
          <span className="ledger__value">{data.counts.reviews}</span>
          <span className="ledger__label">复盘</span>
        </div>
        <div className="ledger__cell">
          <span className="ledger__value">{rate}</span>
          <span className="ledger__label">达成</span>
        </div>
      </div>

      <section className="section">
        <header className="section__head">
          <h2 className="section__title">复盘明细</h2>
          <span className="section__count">
            {String(data.reviews.length).padStart(2, "0")}
          </span>
        </header>

        {data.reviews.length === 0 ? (
          <p className="section__empty">本周还没有复盘。先做，再回来看。</p>
        ) : (
          <div className="review-list">
            {data.reviews.map((entry) => (
              <article
                key={entry.review.id}
                className={
                  entry.review.achieved
                    ? "review-entry review-entry--met"
                    : "review-entry review-entry--unmet"
                }
              >
                <header className="review-entry__head">
                  <span className="review-entry__verdict">
                    {entry.review.achieved
                      ? "达成"
                      : entry.review.outcome
                        ? `未达成 · ${OUTCOME_TEXT[entry.review.outcome]}`
                        : "未达成 · 处置未记录"}
                  </span>
                  <time className="review-entry__time">
                    {formatTime(entry.review.createdAt)}
                  </time>
                </header>

                <p className="weekly-item">
                  <Link to={`/items/${entry.item.id}`}>{entry.item.title}</Link>
                </p>

                {entry.review.gap && (
                  <p>
                    <strong>偏差：</strong>
                    {entry.review.gap}
                  </p>
                )}
                {entry.review.reason && (
                  <p>
                    <strong>原因：</strong>
                    {entry.review.reason}
                  </p>
                )}
                {entry.review.nextAction && (
                  <p>
                    <strong>下一步：</strong>
                    {entry.review.nextAction}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {data.openActions > 0 && (
        <p className="weekly-foot">
          还有 {data.openActions} 条改进项没有转成事项，
          <Link to="/actions">去处理</Link>。
        </p>
      )}
    </div>
  );
}