import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "../api/client";
import { CreateItemForm } from "../components/CreateItemForm";
import { ItemGroup } from "../components/ItemGroup";

export function TodayPage() {
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);

  const dashboard = useQuery({
    queryKey: ["dashboard", "today"],
    queryFn: api.today,
  });

  const startMutation = useMutation({
    mutationFn: api.startItem,
    onSuccess: () => {
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["items"] });
    },
    onError: (error) => {
      setActionError(error instanceof ApiError ? error.message : "操作失败，请重试");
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
  const overdueClass =
    data.counts.overdue > 0 ? "ledger__value ledger__value--alert" : "ledger__value";

  return (
    <div className="page">
      <header>
        <h1 className="page__title">今日</h1>
        <p className="page__note">逾期排在最前，其次是今天到期和正在推进的事。</p>
      </header>

      <div className="ledger">
        <div className="ledger__cell">
          <span className={overdueClass}>{data.counts.overdue}</span>
          <span className="ledger__label">逾期</span>
        </div>
        <div className="ledger__cell">
          <span className="ledger__value">{data.counts.dueToday}</span>
          <span className="ledger__label">今日到期</span>
        </div>
        <div className="ledger__cell">
          <span className="ledger__value">{data.counts.doing}</span>
          <span className="ledger__label">进行中</span>
        </div>
      </div>

      <CreateItemForm />

      {actionError && <p className="error">{actionError}</p>}

      <div className="sections">
        <ItemGroup
          title="逾期"
          tone="alert"
          items={data.overdue}
          emptyText="没有逾期事项。"
          onStart={(id) => startMutation.mutate(id)}
          startingId={startingId}
        />
        <ItemGroup
          title="今日到期"
          items={data.dueToday}
          emptyText="今天没有到期事项。"
          onStart={(id) => startMutation.mutate(id)}
          startingId={startingId}
        />
        <ItemGroup
          title="进行中"
          items={data.doing}
          emptyText="没有正在推进的事项。"
        />
      </div>
    </div>
  );
}
