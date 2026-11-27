import { useState } from "react";
import { Link } from "react-router-dom";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "../api/client";
import { formatTime } from "../lib/format";
import { invalidateActionViews } from "../lib/cache";
import { QueryState } from "../components/QueryState";
import { PageHeader } from "../components/PageHeader";

type Tab = "open" | "converted";

export function ActionsPage({ onQuickAdd }: { onQuickAdd: () => void }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("open");
  const [error, setError] = useState<string | null>(null);
  const [lastConverted, setLastConverted] = useState<{
    content: string;
    itemId: number;
    itemTitle: string;
  } | null>(null);

  const query = useInfiniteQuery({
    queryKey: ["actions", tab],
    queryFn: ({ pageParam }) => api.actionsPage(tab, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });

  const stages = useQuery({
    queryKey: ["dashboard", "stages"],
    queryFn: api.stages,
  });

  const convert = useMutation({
    mutationFn: api.convertAction,
    onSuccess: (result) => {
      setError(null);
      setLastConverted({
        content: result.action.content,
        itemId: result.item.id,
        itemTitle: result.item.title,
      });
      invalidateActionViews(queryClient);
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : "转换失败，请重试");
    },
  });

  const visible = query.data?.pages.flatMap((page) => page.items) ?? [];
  const openCount = stages.data?.actionsOpen ?? 0;
  const convertedCount = stages.data?.actionsConverted ?? 0;

  return (
    <div className="page">
      <PageHeader
        title="改进项"
        note="检查里写下的“经验 / 下一步”会沉淀在这里；转成事项后回到计划，循环才算闭上。"
        onQuickAdd={onQuickAdd}
      />

      <div className="tabs">
        <button
          type="button"
          className={tab === "open" ? "tab tab--on" : "tab"}
          onClick={() => setTab("open")}
        >
          待转化 <span className="tab__count">{openCount}</span>
        </button>
        <button
          type="button"
          className={tab === "converted" ? "tab tab--on" : "tab"}
          onClick={() => setTab("converted")}
        >
          已转化 <span className="tab__count">{convertedCount}</span>
        </button>
      </div>

      {error && <p className="error">{error}</p>}
      {lastConverted && (
        <p className="notice">
          已将「{lastConverted.content}」转为{" "}
          <Link to={`/items/${lastConverted.itemId}`}>{lastConverted.itemTitle}</Link>。
        </p>
      )}

      {query.isPending || query.isError ? (
        <QueryState query={query} loading="正在加载改进项。" />
      ) : visible.length === 0 ? (
        <div className="empty-state">
          <p className="section__empty">
            {tab === "open"
              ? "暂无待转化的改进项。在检查中填写“经验 / 下一步”即可生成。"
              : "暂无已转化的改进项。"}
          </p>
          {tab === "open" ? (
            <Link className="btn btn--line btn--sm empty-state__action" to="/items?stage=doing">
              去执行中事项
            </Link>
          ) : (
            <button
              type="button"
              className="btn btn--line btn--sm empty-state__action"
              onClick={() => setTab("open")}
            >
              查看待转化
            </button>
          )}
        </div>
      ) : (
        <div className="action-lines">
          {visible.map((action) => (
            <article key={action.id} className="action-line">
              <div className="action-line__body">
                <p className="action-line__content">{action.content}</p>
                <p className="action-line__source">
                  来自{" "}
                  <Link to={`/items/${action.itemId}`} className="action-line__link">
                    {action.itemTitle}
                  </Link>
                  <span className="action-line__time">{formatTime(action.createdAt)}</span>
                </p>
              </div>

              {action.convertedToItemId === null ? (
                <button
                  type="button"
                  className="btn btn--line btn--sm"
                  onClick={() => convert.mutate(action.id)}
                  disabled={convert.isPending}
                >
                  {convert.isPending && convert.variables === action.id ? "转换中" : "转为事项"}
                </button>
              ) : (
                <Link to={`/items/${action.convertedToItemId}`} className="action-line__state">
                  已转为事项
                </Link>
              )}
            </article>
          ))}
        </div>
      )}

      {query.hasNextPage && (
        <div className="load-more">
          <button
            type="button"
            className="btn btn--line btn--sm"
            onClick={() => void query.fetchNextPage()}
            disabled={query.isFetchingNextPage}
          >
            {query.isFetchingNextPage ? "加载中" : "加载更多"}
          </button>
        </div>
      )}
    </div>
  );
}
