import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type { ExecutionEntry } from "@pdca/shared";
import { api } from "../api/client";
import { WeeklyPage } from "./WeeklyPage";
import { formatDue, formatTime } from "../lib/format";
import { QueryState } from "../components/QueryState";

/**
 * Check 阶段只看检查队列，不再重复执行板的全部事项。
 * 进入队列的条件：已过截止时间，或已经留下至少一条执行记录。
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
          对照计划时写下的预期结果，回答一个问题：做到了没有。执行中事项只有在留下执行记录或过了截止时间后，才进入这里。
        </p>
      </header>

      <section className="section">
        <header className="section__head">
          <h2 className="section__title">检查队列</h2>
          <span className="section__count">
            {String(entries.length).padStart(2, "0")}
          </span>
        </header>

        {query.isPending || query.isError ? (
          <QueryState query={query} loading="正在加载检查队列。" />
        ) : entries.length === 0 ? (
          <p className="section__empty">
            检查队列是空的。执行中的事项留下第一条执行记录后，会自动出现在这里。
          </p>
        ) : (
          <div>
            {entries.map(({ item, logCount, lastLogAt, overdue: isOverdue }) => {
              const due = formatDue(item.dueAt);
              return (
                <article key={item.id} className="row">
                  <div>
                    <Link to={`/items/${item.id}`} className="row__title">
                      {item.title}
                    </Link>
                    {item.goal && <p className="row__goal">预期结果：{item.goal}</p>}
                    <div className="row__meta">
                      <span className={isOverdue ? "due due--late" : "due"}>
                        {due.text}
                      </span>
                      {isOverdue && <span className="flag">已过截止时间</span>}
                      <span>
                        {logCount === 0
                          ? "还没有执行记录"
                          : `执行记录 ${logCount} 条 · 最后 ${formatTime(lastLogAt ?? 0)}`}
                      </span>
                    </div>
                  </div>

                  <Link to={`/items/${item.id}`} className="btn btn--line btn--sm">
                    提交检查
                  </Link>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {overdue > 0 && (
        <p className="page__foot">
          其中 {overdue} 条已经过了截止时间，越早处理越容易补回真实原因。
        </p>
      )}

      <section className="stage-weekly">
        <WeeklyPage />
      </section>
    </div>
  );
}
