import type { UseQueryResult } from "@tanstack/react-query";

interface QueryStateProps {
  query: Pick<UseQueryResult<unknown, Error>, "isPending" | "isError" | "error">;
  loading: string;
  errorPrefix?: string;
}

/**
 * 只负责「加载中 / 加载失败」两种状态，内容仍由页面自己渲染。
 * 页面不再各写一套 <p className="state-text">。
 */
export function QueryState({ query, loading, errorPrefix = "加载失败：" }: QueryStateProps) {
  if (query.isPending) {
    return <p className="state-text">{loading}</p>;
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