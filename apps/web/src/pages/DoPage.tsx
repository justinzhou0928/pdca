import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type { ExecutionEntry } from "@pdca/shared";
import { api } from "../api/client";
import { formatDue, formatTime } from "../lib/format";
import { PRIORITY_TEXT } from "../lib/labels";
import { QueryState } from "../components/QueryState";

/**
 * Do 阶段看全过程：所有执行中的事项，加上执行记录条数与最后记录时间。
 * 还没有任何记录的事项也在这里，提醒它其实没动过。
 */
export function DoPage() {
  const query = useQuery({
    queryKey: ["dashboard", "execution"],
    queryFn: api.execution,
  });

  const entries: ExecutionEntry[] = query.data ?? [];
  const overdue = entries.filter((entry) => entry.overdue).length;
  const logTotal = entries.reduce((sum, entry) => sum + entry.logCount, 0);

  return (
    <div className="page">
      <header>
        <h1 className="page__title">D · 执行</h1>
        <p className="page__note">
          执行中事项的全景。做完一段就当场记一条执行记录，检查阶段才有依据；没有记录的执行，等于没发生。
        </p>
      </header>

      <div className="ledger">
        <div className="ledger__cell">
          <span className="ledger__value">{entries.length}</span>
          <span className="ledger__label">执行中</span>
        </div>
        <div className="ledger__cell">
          <span
            className={overdue > 0 ? "ledger__value ledger__value--alert" : "ledger__value"}
          >
            {overdue}
          </span>
          <span className="ledger__label">已过截止</span>
        </div>
        <div className="ledger__cell">
          <span className="ledger__value">{logTotal}</span>
          <span className="ledger__label">执行记录</span>
        </div>
      </div>

      {query.isPending || query.isError ? (
        <QueryState query={query} loading="正在加载执行中的事项。" />
      ) : entries.length === 0 ? (
        <p className="section__empty">
          没有正在执行的事项。先去 <Link to="/plan">P · 计划</Link> 把一条计划中的事项开始执行。
        </p>
      ) : (
        <div className="stage-cards">
          {entries.map(({ item, logCount, lastLogAt, overdue: isOverdue }) => {
            const due = formatDue(item.dueAt);
            return (
              <article key={item.id} className="stage-card">
                <div className="stage-card__main">
                  <Link to={`/items/${item.id}`} className="stage-card__title">
                    {item.title}
                  </Link>

                  <div className="stage-card__meta">
                    <span className={isOverdue ? "due due--late" : "due"}>{due.text}</span>
                    <span>
                      优先级 {PRIORITY_TEXT[item.priority]}
                    </span>
                    {logCount === 0 ? (
                      <span className="flag">还没有执行记录</span>
                    ) : (
                      <span className="stage-card__logs">
                        执行记录 {logCount} 条 · 最后 {formatTime(lastLogAt ?? 0)}
                      </span>
                    )}
                    {item.tags.length > 0 && (
                      <span className="tags">
                        {item.tags.map((tag) => `#${tag}`).join("  ")}
                      </span>
                    )}
                  </div>

                  {item.goal && <p className="stage-card__goal">{item.goal}</p>}
                </div>

                <div className="stage-card__side">
                  <Link to={`/items/${item.id}?log=1`} className="btn btn--solid btn--sm">
                    记一笔
                  </Link>
                  <Link to={`/items/${item.id}`} className="stage-card__review">
                    提交检查
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
