import type { UseQueryResult } from "@tanstack/react-query";

interface QueryStateProps {
  query: Pick<UseQueryResult<unknown, Error>, "isPending" | "isError" | "error">;
  loading: string;
  errorPrefix?: string;
}

/**
 * 只负责「加载中 / 加载失败」两种状态，内容仍由页面自己渲染。
 * 加载中给三行骨架屏（reduced-motion 下自动静态），文案保留给读屏器。
 */
export function QueryState({ query, loading, errorPrefix = "加载失败：" }: QueryStateProps) {
  if (query.isPending) {
    return (
      <div className="skeleton-list" role="status">
        <p className="sr-only">{loading}</p>
        {[0, 1, 2].map((row) => (
          <div key={row} className="skeleton-row" aria-hidden="true">
            <span className="skeleton skeleton__title" />
            <span className="skeleton skeleton__meta" />
          </div>
        ))}
      </div>
    );
  }

  if (query.isError) {
    return (
      <p className="state-text">
        {errorPrefix}
        {query.error?.message ?? "未知错误"}
      </p>
    );
  }

  return null;
}
