import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "../api/client";
import { formatTime } from "../lib/format";

type Tab = "open" | "converted";

export function ActionsPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("open");
  const [error, setError] = useState<string | null>(null);
  const [lastConverted, setLastConverted] = useState<{
    content: string;
    itemId: number;
    itemTitle: string;
  } | null>(null);

  const query = useQuery({
    queryKey: ["actions", "all"],
    queryFn: () => api.actions("all"),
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
      void queryClient.invalidateQueries({ queryKey: ["actions"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["items"] });
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : "转换失败，请重试");
    },
  });

  const all = query.data ?? [];
  const open = all.filter((action) => action.convertedToItemId === null);
  const converted = all.filter((action) => action.convertedToItemId !== null);
  const visible = tab === "open" ? open : converted;

  return (
    <div className="page">
      <header>
        <h1 className="page__title">改进项</h1>
        <p className="page__note">复盘里的下一步会沉淀到这里，转为新事项后重新进入计划。</p>
      </header>

      <div className="tabs">
        <button
          type="button"
          className={tab === "open" ? "tab tab--on" : "tab"}
          onClick={() => setTab("open")}
        >
          待转化 <span className="tab__count">{open.length}</span>
        </button>
        <button
          type="button"
          className={tab === "converted" ? "tab tab--on" : "tab"}
          onClick={() => setTab("converted")}
        >
          已转化 <span className="tab__count">{converted.length}</span>
        </button>
      </div>

      {error && <p className="error">{error}</p>}
      {lastConverted && (
        <p className="notice">
          已将「{lastConverted.content}」转为{" "}
          <Link to={`/items/${lastConverted.itemId}`}>{lastConverted.itemTitle}</Link>。
        </p>
      )}

      {query.isPending ? (
        <p className="state-text">正在加载改进项。</p>
      ) : query.isError ? (
        <p className="state-text">加载失败：{query.error.message}</p>
      ) : visible.length === 0 ? (
        <p className="section__empty">
          {tab === "open"
            ? "没有待转化的改进项。提交复盘时填写“下一步”即可生成。"
            : "还没有改进项被转为事项。"}
        </p>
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
    </div>
  );
}
