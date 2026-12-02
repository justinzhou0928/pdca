import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import isoWeek from "dayjs/plugin/isoWeek.js";
import { api } from "../api/client";
import { formatDue, formatTime } from "../lib/format";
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

      <section className={isCurrent ? "panel flow-panel" : "panel flow-panel section--hidden"}>
        <header className="panel__head">
          <div>
            <h2 className="panel__title">需要收口</h2>
            <p className="panel__note">执行中缺少记录，或已逾期但还没检查的事项。</p>
          </div>
          <span className="panel__badge panel__badge--alert">
            {String(closure.data?.needsCloseCount ?? 0).padStart(2, "0")}
          </span>
        </header>

        {needsClose.length === 0 ? (
          <div className="panel__empty">
            <p>没有需要收口的事项。</p>
            <span>执行中事项都有记录，也没有逾期未检查的。</span>
          </div>
        ) : (
          <div className="mini-table mini-table--close">
            <div className="mini-table__head" aria-hidden="true">
              <span>事项</span>
              <span>原因</span>
              <span>截止</span>
              <span className="mini-table__act">操作</span>
            </div>
            {needsClose.map((entry) => {
              const due = formatDue(entry.item.dueAt);
              return (
                <div key={entry.item.id} className="mini-table__row">
                  <Link to={`/items/${entry.item.id}`} className="mini-table__title">
                    {entry.item.title}
                  </Link>
                  <span className="mini-table__chips">
                    {entry.reasons.map((reason) => (
                      <span key={reason} className="chip chip--alert">
                        {REASON_TEXT[reason]}
                      </span>
                    ))}
                  </span>
                  <span className={due.overdue ? "mini-table__due mini-table__due--late" : "mini-table__due"}>
                    {due.text}
                  </span>
                  <span className="mini-table__act">
                    <Link to={`/items/${entry.item.id}#check`} className="btn btn--line btn--sm">
                      去收口
                    </Link>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className={isCurrent ? "panel flow-panel" : "panel flow-panel section--hidden"}>
        <header className="panel__head">
          <div>
            <h2 className="panel__title">A 待转化</h2>
            <p className="panel__note">检查里沉淀的改进项，转成事项才算回到计划。</p>
          </div>
          <span className="panel__badge">
            {String(closure.data?.openActionCount ?? 0).padStart(2, "0")}
          </span>
        </header>

        {openActions.length === 0 ? (
          <div className="panel__empty">
            <p>没有待转化的改进项。</p>
            <span>检查时填写「经验 / 下一步」会生成改进项。</span>
          </div>
        ) : (
          <>
            <div className="mini-table mini-table--action">
              <div className="mini-table__head" aria-hidden="true">
                <span>改进项</span>
                <span>来源事项</span>
                <span>记录时间</span>
                <span className="mini-table__act">操作</span>
              </div>
              {openActions.map((action) => (
                <div key={action.id} className="mini-table__row">
                  <span className="mini-table__title mini-table__title--text">{action.content}</span>
                  <Link to={`/items/${action.itemId}`} className="mini-table__source">
                    {action.itemTitle}
                  </Link>
                  <time className="mini-table__due">{formatTime(action.createdAt)}</time>
                  <span className="mini-table__act">
                    <Link to="/act" className="btn btn--line btn--sm">
                      去处理
                    </Link>
                  </span>
                </div>
              ))}
            </div>
            <p className="panel__foot">
              还有 {closure.data?.openActionCount ?? 0} 条待处理，<Link to="/act">前往改进项</Link>。
            </p>
          </>
        )}
      </section>

      <section className="panel flow-panel">
        <header className="panel__head">
          <div>
            <h2 className="panel__title">逐条检查</h2>
            <p className="panel__note">按事项折叠，展开看实际结果、偏差与下一步。</p>
          </div>
          <span className="panel__badge">{String(data.reviews.length).padStart(2, "0")}</span>
        </header>

        {data.reviews.length === 0 ? (
          <div className="panel__empty">
            <p>本周暂无检查记录。</p>
            <Link className="btn btn--line btn--sm" to="/items?stage=doing">
              去执行中事项
            </Link>
          </div>
        ) : (
          <div className="tree">
            {data.reviews.map((entry, index) => (
              <details key={entry.review.id} className="tree__node" open={index === 0}>
                <summary className="tree__head">
                  <span className="tree__chevron" aria-hidden="true" />
                  <span
                    className={
                      entry.review.achieved
                        ? "tree__verdict tree__verdict--ok"
                        : "tree__verdict tree__verdict--bad"
                    }
                  >
                    {entry.review.achieved
                      ? "达成"
                      : entry.review.outcome
                        ? `未达成 · ${OUTCOME_TEXT[entry.review.outcome]}`
                        : "未达成"}
                  </span>
                  <span className="tree__title">{entry.item.title}</span>
                  <time className="tree__time">{formatTime(entry.review.createdAt)}</time>
                </summary>

                <div className="tree__body">
                  <dl className="tree__fields">
                    {entry.review.evidence && (
                      <div>
                        <dt>实际结果</dt>
                        <dd>{entry.review.evidence}</dd>
                      </div>
                    )}
                    {entry.review.gap && (
                      <div>
                        <dt>偏差</dt>
                        <dd>{entry.review.gap}</dd>
                      </div>
                    )}
                    {entry.review.reason && (
                      <div>
                        <dt>原因</dt>
                        <dd>{entry.review.reason}</dd>
                      </div>
                    )}
                    {entry.review.nextAction && (
                      <div>
                        <dt>下一步</dt>
                        <dd>{entry.review.nextAction}</dd>
                      </div>
                    )}
                  </dl>
                  <Link to={`/items/${entry.item.id}`} className="tree__link">
                    打开事项 →
                  </Link>
                </div>
              </details>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
