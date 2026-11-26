import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type { ExecutionEntry } from "@pdca/shared";
import { api } from "../api/client";
import { formatDue, formatTime } from "../lib/format";
import { QueryState } from "../components/QueryState";

/**
 * Check 阶段只回答一个问题：到点的事项，做到了没有。
 * 队列只收「今天到期」和「已逾期」的执行中事项；还在执行的不进来催检查。
 * 整行可点进详情提交检查；本周明细是独立的 /weekly 页，不嵌在这里。
 */
export function CheckPage() {
  const query = useQuery({
    queryKey: ["dashboard", "check-queue"],
    queryFn: api.checkQueue,
  });

  const entries: ExecutionEntry[] = query.data ?? [];
  const overdue = entries.filter((entry) => entry.overdue).length;

  return (
    <div className="page">
      <header>
        <h1 className="page__title">C · 检查</h1>
        <p className="page__note">
          到点了才检查：这里只放今天到期和已逾期的执行中事项。还在执行的留在 D 页；提前完成的，直接在事项详情里提交检查。
        </p>
      </header>

      <section className="section">
        <header className="section__head">
          <h2 className="section__title">该检查了</h2>
          <span className="section__count">
            {String(entries.length).padStart(2, "0")}
          </span>
        </header>

        {query.isPending || query.isError ? (
          <QueryState query={query} loading="正在加载检查队列。" />
        ) : entries.length === 0 ? (
          <p className="section__empty">
            现在没有到期的事项。执行中的事项到了截止日会自动出现在这里。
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
                      <span className={isOverdue ? "due due--late" : "due"}>
                        {due.text}
                      </span>
                      {logCount === 0 ? (
                        <span className="flag">还没有执行记录</span>
                      ) : (
                        <span className="stage-card__logs">
                          执行记录 {logCount} 条 · 最后 {formatTime(lastLogAt ?? 0)}
                        </span>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {overdue > 0 && (
        <p className="page__foot">
          其中 {overdue} 条已逾期，越早检查越容易补回真实原因。
        </p>
      )}

      <p className="page__foot">
        <Link to="/weekly">本周检查明细</Link>
      </p>
    </div>
  );
}
