import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import type { Item } from "@pdca/shared";
import { ApiError, api } from "../api/client";
import { CreateItemForm } from "../components/CreateItemForm";
import { formatDue } from "../lib/format";
import { PRIORITY_TEXT } from "../lib/labels";
import { invalidateItemViews } from "../lib/cache";
import { QueryState } from "../components/QueryState";

function sortByDue(items: Item[]): Item[] {
  return [...items].sort((left, right) => {
    const leftDue = left.dueAt ?? Number.MAX_SAFE_INTEGER;
    const rightDue = right.dueAt ?? Number.MAX_SAFE_INTEGER;
    if (leftDue !== rightDue) return leftDue - rightDue;
    return right.priority - left.priority;
  });
}

export function PlanPage() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["items", "stage", "plan"],
    queryFn: () =>
      api.listItemsPage({ status: "plan", archived: "exclude", limit: 200 }),
  });

  const start = useMutation({
    mutationFn: api.startItem,
    onSuccess: () => {
      invalidateItemViews(queryClient);
    },
  });

  const items = sortByDue(query.data?.items ?? []);
  const truncated = query.data?.nextCursor !== null && query.data !== undefined;
  const startError =
    start.error instanceof ApiError ? start.error.message : start.error ? "操作失败" : null;

  return (
    <div className="page">
      <header>
        <h1 className="page__title">P · 计划</h1>
        <p className="page__note">
          这一步只做一件事：先写下标题。预期结果、截止时间、优先级在「补充细节」里补，缺了会让后面两步失焦。
        </p>
      </header>

      <CreateItemForm />

      {startError && <p className="error">{startError}</p>}

      <section className="section">
        <header className="section__head">
          <h2 className="section__title">计划中，等待开始</h2>
          <span className="section__count">{String(items.length).padStart(2, "0")}</span>
        </header>

        {query.isPending || query.isError ? (
          <QueryState query={query} loading="正在加载计划。" />
        ) : items.length === 0 ? (
          <p className="section__empty">
            计划是空的。先在上面记一件真正要推进的事，再谈执行。
          </p>
        ) : (
          <div>
            {items.map((item) => {
              const due = formatDue(item.dueAt);
              return (
                <article key={item.id} className="row">
                  <div>
                    <Link to={`/items/${item.id}`} className="row__title">
                      {item.title}
                    </Link>
                    {item.goal && <p className="row__goal">{item.goal}</p>}
                    <div className="row__meta">
                      <span className={due.overdue ? "due due--late" : "due"}>
                        {due.text}
                      </span>
                      <span className="row__status">
                      优先级 {PRIORITY_TEXT[item.priority]}
                      </span>
                      {item.tags.length > 0 && (
                        <span className="tags">
                          {item.tags.map((tag) => `#${tag}`).join("  ")}
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="btn btn--line btn--sm"
                    onClick={() => start.mutate(item.id)}
                    disabled={start.isPending}
                  >
                    {start.isPending && start.variables === item.id ? "启动中" : "开始执行"}
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {items.length > 0 && (
        <p className="page__foot">
          计划里超过 {dayjs().format("M 月 D 日")} 仍未开始的事，会出现在今日总览的「逾期」里。
        </p>
      )}

      {truncated && (
        <p className="page__foot">
          计划超过 200 条，这里按截止时间显示最近更新的 200 条；完整台账请到
          <Link to="/items"> 全部事项</Link> 查看。
        </p>
      )}
    </div>
  );
}
