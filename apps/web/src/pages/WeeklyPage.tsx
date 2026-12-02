import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import isoWeek from "dayjs/plugin/isoWeek.js";
import { api } from "../api/client";
import { formatTime } from "../lib/format";
import { OUTCOME_TEXT } from "../lib/labels";
import { QueryState } from "../components/QueryState";
import { PageHeader } from "../components/PageHeader";
import { BarList, ColumnChart, Donut, StatCard } from "../components/viz";

dayjs.extend(isoWeek);

const REASON_TEXT: Record<string, string> = {
  overdue: "已过期",
  noLog: "无执行记录",
};

function toWeekParam(ms: number): string {
  const day = dayjs(ms);
  return `${day.isoWeekYear()}-W${String(day.isoWeek()).padStart(2, "0")}`;
}

export function WeeklyPage({ onQuickAdd }: { onQuickAdd: () => void }) {
  const [week, setWeek] = useState<string | undefined>(undefined);
  const query = useQuery({
    queryKey: ["dashboard", "weekly", week ?? "current"],
    queryFn: () => api.weekly(week),
  });
  const closure = useQuery({ queryKey: ["dashboard", "closure"], queryFn: api.closure });
  const stages = useQuery({ queryKey: ["dashboard", "stages"], queryFn: api.stages });

  if (query.isPending || query.isError) {
    return (
      <div className="weekly">
        <QueryState query={query} loading="正在汇总本周检查。" errorPrefix="周回顾加载失败：" />
      </div>
    );
  }

  const data = query.data;
  const rate =
    data.counts.reviews === 0
      ? "0%"
      : `${Math.round((data.counts.achieved / data.counts.reviews) * 100)}%`;
  const rateNumber =
    data.counts.reviews === 0
      ? 0
      : Math.round((data.counts.achieved / data.counts.reviews) * 100);
  const periodStart = dayjs(data.period.from);
  const previousWeek = periodStart.subtract(7, "day");
  const nextWeek = periodStart.add(7, "day");
  const canGoNext = nextWeek.valueOf() <= dayjs().valueOf();
  const isCurrent = week === undefined;
  const needsClose = closure.data?.needsClose ?? [];
  const openActions = closure.data?.openActions ?? [];

  return (
    <div className="weekly">
      <PageHeader
        title="周回顾"
        note={`${data.week} · ${periodStart.format("MM.DD")} 至 ${dayjs(data.period.to).format("MM.DD")}`}
        onQuickAdd={onQuickAdd}
      />

      <div className="week-nav" aria-label="切换回顾周">
        <button
          type="button"
          className="btn btn--line btn--sm"
          onClick={() => setWeek(toWeekParam(previousWeek.valueOf()))}
        >
          ← 上一周
        </button>
        <button type="button" className="btn btn--text" onClick={() => setWeek(undefined)}>
          本周
        </button>
        <button
          type="button"
          className="btn btn--line btn--sm"
          onClick={() => setWeek(toWeekParam(nextWeek.valueOf()))}
          disabled={!canGoNext}
        >
          下一周 →
        </button>
      </div>

      <div className="stat-grid stat-grid--four">
        <StatCard
          label="新增计划"
          value={data.counts.planned}
          tone="info"
          hint="本周进入 P 阶段"
          ratio={data.counts.planned === 0 ? 0 : 1}
        />
        <StatCard
          label="执行记录"
          value={data.counts.logs}
          tone="ok"
          hint="D 阶段流水"
          ratio={data.counts.planned === 0 ? 0 : Math.min(1, data.counts.logs / Math.max(1, data.counts.planned))}
        />
        <StatCard
          label="检查"
          value={data.counts.reviews}
          tone="warn"
          hint="C 阶段收口"
          ratio={data.counts.logs === 0 ? 0 : Math.min(1, data.counts.reviews / Math.max(1, data.counts.logs))}
        />
        <StatCard
          label="达成率"
          value={rate}
          tone={rateNumber >= 60 ? "ok" : "alert"}
          hint={`${data.counts.achieved} / ${data.counts.reviews} 达成`}
          ratio={rateNumber / 100}
        />
      </div>
      {data.counts.reviews === 0 && (
        <p className="weekly-note">本周还没有检查记录，达成率按 0% 展示。</p>
      )}

      <div className="dash-grid dash-grid--weekly">
        <section className="panel">
          <header className="panel__head panel__head--tight">
            <h2 className="panel__title">闭环节奏</h2>
            <span className="panel__hint">计划 → 执行 → 检查 → 达成</span>
          </header>
          <ColumnChart
            items={[
              { label: "计划", value: data.counts.planned, color: "var(--st-p)" },
              { label: "执行", value: data.counts.logs, color: "var(--st-d)" },
              { label: "检查", value: data.counts.reviews, color: "var(--st-c)" },
              { label: "达成", value: data.counts.achieved, color: "var(--accent)" },
            ]}
            height={118}
          />
        </section>

        <section className="panel">
          <header className="panel__head panel__head--tight">
            <h2 className="panel__title">达成质量</h2>
            <span className="panel__hint">{data.week}</span>
          </header>
          <div className="panel__donut">
            <Donut percent={rateNumber} label="达成率" sublabel="达成" size={104} />
            <BarList
              items={[
                { label: "达成", value: data.counts.achieved, color: "var(--accent)" },
                {
                  label: "未达成",
                  value: Math.max(0, data.counts.reviews - data.counts.achieved),
                  color: "var(--alert)",
                },
                { label: "改进项", value: stages.data?.actionsOpen ?? 0, color: "var(--st-a)" },
              ]}
            />
          </div>
        </section>
      </div>

      <section className={isCurrent ? "section" : "section section--hidden"}>
        <header className="section__head">
          <h2 className="section__title">需要收口</h2>
          <span className="section__count">
            {String(closure.data?.needsCloseCount ?? 0).padStart(2, "0")}
          </span>
        </header>
        {needsClose.length === 0 ? (
          <p className="section__empty">执行中事项都有记录，也没有逾期未检查的。</p>
        ) : (
          <div>
            {needsClose.map((entry) => (
              <Link key={entry.item.id} to={`/items/${entry.item.id}`} className="weekly-line">
                <span>{entry.item.title}</span>
                <span className="weekly-line__meta">
                  {entry.reasons.map((reason) => REASON_TEXT[reason]).join(" · ")}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className={isCurrent ? "section" : "section section--hidden"}>
        <header className="section__head">
          <h2 className="section__title">A 待转化</h2>
          <span className="section__count">
            {String(closure.data?.openActionCount ?? 0).padStart(2, "0")}
          </span>
        </header>
        {openActions.length === 0 ? (
          <p className="section__empty">没有待转化的改进项。</p>
        ) : (
          <div>
            {openActions.map((action) => (
              <Link key={action.id} to={`/items/${action.itemId}`} className="weekly-line">
                <span>{action.content}</span>
                <span className="weekly-line__meta">来自 {action.itemTitle}</span>
              </Link>
            ))}
            <p className="weekly-foot">
              还有 {closure.data?.openActionCount ?? 0} 条待处理，<Link to="/act">前往改进项</Link>。
            </p>
          </div>
        )}
      </section>

      <section className="section">
        <header className="section__head">
          <h2 className="section__title">逐条检查</h2>
          <span className="section__count">
            {String(data.reviews.length).padStart(2, "0")}
          </span>
        </header>

        {data.reviews.length === 0 ? (
          <div className="empty-state">
            <p className="section__empty">本周暂无检查记录。</p>
            <Link className="btn btn--line btn--sm empty-state__action" to="/items?stage=doing">
              去执行中事项
            </Link>
          </div>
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
                {entry.review.evidence && (
                  <p>
                    <strong>实际结果：</strong>
                    {entry.review.evidence}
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
    </div>
  );
}
