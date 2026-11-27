import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "../api/client";
import { ItemGroup } from "../components/ItemGroup";
import { PageHeader } from "../components/PageHeader";
import { invalidateItemViews } from "../lib/cache";

export function TodayPage({ onQuickAdd }: { onQuickAdd: () => void }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [actionError, setActionError] = useState<string | null>(null);

  const dashboard = useQuery({
    queryKey: ["dashboard", "today"],
    queryFn: api.today,
  });

  const checkQueue = useQuery({
    queryKey: ["dashboard", "check-queue"],
    queryFn: api.checkQueue,
  });

  const startMutation = useMutation({
    mutationFn: api.startItem,
    onSuccess: () => {
      setActionError(null);
      invalidateItemViews(queryClient);
    },
    onError: (error) => {
      setActionError(error instanceof ApiError ? error.message : "操作失败，请重试");
    },
  });

  const dueMutation = useMutation({
    mutationFn: (input: { id: number; dueAt: number | null }) =>
      api.updateItem(input.id, { dueAt: input.dueAt }),
    onSuccess: () => {
      setActionError(null);
      invalidateItemViews(queryClient);
    },
    onError: (error) => {
      setActionError(error instanceof ApiError ? error.message : "改期失败，请重试");
    },
  });

  const startingId = startMutation.isPending ? (startMutation.variables ?? null) : null;

  if (dashboard.isPending) {
    return (
      <div className="page">
        <p className="state-text">正在载入今日事项。</p>
      </div>
    );
  }

  if (dashboard.isError) {
    return (
      <div className="page">
        <p className="state-text">今日视图加载失败：{dashboard.error.message}</p>
        <button
          type="button"
          className="btn btn--line btn--sm"
          onClick={() => void dashboard.refetch()}
        >
          重试
        </button>
      </div>
    );
  }

  const data = dashboard.data;
  const checkItems = (checkQueue.data ?? []).map((entry) => entry.item);
  const checkIds = new Set(checkItems.map((item) => item.id));
  // 同一条执行中事项不能既出现在“待检查”又出现在“执行中”。
  const doingOnly = data.doing.filter((item) => !checkIds.has(item.id));

  const totalToday =
    data.overdue.length +
    checkItems.length +
    data.dueToday.length +
    data.unscheduled.length +
    doingOnly.length;
  const onTag = (tag: string): void => {
    navigate(`/items?tag=${encodeURIComponent(tag)}`);
  };

  return (
    <div className="page">
      <PageHeader
        title="今日总览"
        note="先处理逾期与待检查；需要时新建事项。"
        onQuickAdd={onQuickAdd}
      />

      <div className={`today-summary${data.overdue.length > 0 ? " today-summary--alert" : ""}`}>
        <span>
          <strong>{data.overdue.length}</strong> 逾期
        </span>
        <span>
          <strong>{checkItems.length}</strong> 待检查
        </span>
        <span>
          <strong>{data.dueToday.length}</strong> 今日到期
        </span>
        <span>
          <strong>{doingOnly.length}</strong> 执行中
        </span>
        <span>
          <strong>{data.unscheduled.length}</strong> 未排期
        </span>
        <span className="today-summary__total">{totalToday} 条今日待办</span>
      </div>

      {actionError && <p className="error">{actionError}</p>}
      {checkQueue.isError && <p className="error">待检查列表加载失败：{checkQueue.error.message}</p>}

      {totalToday === 0 ? (
        <div className="today-empty">
          <p className="section__empty">今天没有到期或待检查的事项。</p>
          <p className="hint">用上方「＋ 新建事项」记下下一件事，或按 N。</p>
        </div>
      ) : (
        <div className="sections">
          <ItemGroup
            title="逾期"
            tone="alert"
            items={data.overdue}
            emptyText="没有逾期事项。"
            onStart={(id) => startMutation.mutate(id)}
            startingId={startingId}
            onEditDue={(id, dueAt) => dueMutation.mutate({ id, dueAt })}
            onTag={onTag}
          />
          <ItemGroup
            title="待检查"
            tone="alert"
            items={checkItems}
            emptyText="暂无到期待检查的事项。"
            showCheck
            onEditDue={(id, dueAt) => dueMutation.mutate({ id, dueAt })}
            onTag={onTag}
          />
          <ItemGroup
            title="未排期"
            items={data.unscheduled}
            emptyText="没有未排期的计划事项。"
            onStart={(id) => startMutation.mutate(id)}
            startingId={startingId}
            onEditDue={(id, dueAt) => dueMutation.mutate({ id, dueAt })}
            onTag={onTag}
          />
          <ItemGroup
            title="今日到期"
            items={data.dueToday}
            emptyText="今日无到期事项。"
            onStart={(id) => startMutation.mutate(id)}
            startingId={startingId}
            onEditDue={(id, dueAt) => dueMutation.mutate({ id, dueAt })}
            onTag={onTag}
          />
          <ItemGroup
            title="执行中"
            items={doingOnly}
            emptyText="暂无执行中事项。"
            showCheck
            showLog
            onEditDue={(id, dueAt) => dueMutation.mutate({ id, dueAt })}
            onTag={onTag}
          />
        </div>
      )}
    </div>
  );
}
