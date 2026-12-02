import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "../api/client";
import { ItemGroup } from "../components/ItemGroup";
import { PageHeader } from "../components/PageHeader";
import { BarList, Donut, StatCard } from "../components/viz";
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

  const stages = useQuery({
    queryKey: ["dashboard", "stages"],
    queryFn: api.stages,
  });

  const closure = useQuery({
    queryKey: ["dashboard", "closure"],
    queryFn: api.closure,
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

  const weekly = closure.data?.week;
  const achieveRate =
    weekly && weekly.reviews > 0 ? Math.round((weekly.achieved / weekly.reviews) * 100) : 0;

  return (
    <div className="page">
      <PageHeader
        title="今日总览"
        note="先处理逾期与待检查；需要时新建事项。"
        onQuickAdd={onQuickAdd}
      />

      <div className="stat-grid">
        <StatCard
          label="逾期"
          value={data.overdue.length}
          tone="alert"
          ratio={totalToday === 0 ? 0 : data.overdue.length / totalToday}
          hint={data.overdue.length > 0 ? "需要今天优先处理" : "没有逾期"}
        />
        <StatCard
          label="待检查"
          value={checkItems.length}
          tone="warn"
          ratio={totalToday === 0 ? 0 : checkItems.length / totalToday}
          hint="到期需收口"
        />
        <StatCard
          label="今日到期"
          value={data.dueToday.length}
          tone="info"
          ratio={totalToday === 0 ? 0 : data.dueToday.length / totalToday}
          hint="按计划今天完成"
        />
        <StatCard
          label="执行中"
          value={doingOnly.length}
          tone="ok"
          ratio={totalToday === 0 ? 0 : doingOnly.length / totalToday}
          hint="正在推进"
        />
        <StatCard
          label="未排期"
          value={data.unscheduled.length}
          ratio={totalToday === 0 ? 0 : data.unscheduled.length / totalToday}
          hint="计划中，尚未定时"
        />
      </div>

      {actionError && <p className="error">{actionError}</p>}
      {checkQueue.isError && <p className="error">待检查列表加载失败：{checkQueue.error.message}</p>}

      <div className="dash-grid">
        <section className="panel panel--queue">
          <header className="panel__head">
            <div>
              <h2 className="panel__title">今日队列</h2>
              <p className="panel__note">按处理顺序排列：逾期 → 待检查 → 未排期 → 今日到期 → 执行中</p>
            </div>
            <span className={data.overdue.length > 0 ? "panel__badge panel__badge--alert" : "panel__badge"}>
              {totalToday} 条
            </span>
          </header>

          {totalToday === 0 ? (
            <div className="panel__empty">
              <p>今天没有到期或待检查的事项。</p>
              <span>用「＋ 新建事项」记下下一件事，或按 N。</span>
            </div>
          ) : (
            <div className="queue">
              <ItemGroup
                title="逾期"
                tone="alert"
                items={data.overdue}
                emptyText="没有逾期事项。"
                onStart={(id) => startMutation.mutate(id)}
                startingId={startingId}
                onEditDue={(id, dueAt) => dueMutation.mutate({ id, dueAt })}
                onTag={onTag}
                hideEmpty
              />
              <ItemGroup
                title="待检查"
                tone="alert"
                items={checkItems}
                emptyText="暂无到期待检查的事项。"
                showCheck
                onEditDue={(id, dueAt) => dueMutation.mutate({ id, dueAt })}
                onTag={onTag}
                hideEmpty
              />
              <ItemGroup
                title="未排期"
                items={data.unscheduled}
                emptyText="没有未排期的计划事项。"
                onStart={(id) => startMutation.mutate(id)}
                startingId={startingId}
                onEditDue={(id, dueAt) => dueMutation.mutate({ id, dueAt })}
                onTag={onTag}
                hideEmpty
              />
              <ItemGroup
                title="今日到期"
                items={data.dueToday}
                emptyText="今日无到期事项。"
                onStart={(id) => startMutation.mutate(id)}
                startingId={startingId}
                onEditDue={(id, dueAt) => dueMutation.mutate({ id, dueAt })}
                onTag={onTag}
                hideEmpty
              />
              <ItemGroup
                title="执行中"
                items={doingOnly}
                emptyText="暂无执行中事项。"
                showCheck
                showLog
                onEditDue={(id, dueAt) => dueMutation.mutate({ id, dueAt })}
                onTag={onTag}
                hideEmpty
              />
            </div>
          )}
        </section>

        <aside className="dash-side">
          <section className="panel">
            <header className="panel__head panel__head--tight">
              <h2 className="panel__title">本周闭环</h2>
              <button
                type="button"
                className="btn btn--text"
                onClick={() => navigate("/weekly")}
              >
                周回顾 →
              </button>
            </header>
            <div className="panel__donut">
              <Donut percent={achieveRate} label="达成率" sublabel="达成率" />
              <dl className="panel__facts">
                <div>
                  <dt>计划</dt>
                  <dd>{weekly?.planned ?? 0}</dd>
                </div>
                <div>
                  <dt>执行</dt>
                  <dd>{weekly?.logs ?? 0}</dd>
                </div>
                <div>
                  <dt>检查</dt>
                  <dd>{weekly?.reviews ?? 0}</dd>
                </div>
              </dl>
            </div>
          </section>

          <section className="panel">
            <header className="panel__head panel__head--tight">
              <h2 className="panel__title">阶段负载</h2>
              <span className="panel__hint">实时</span>
            </header>
            <BarList
              items={[
                {
                  label: "计划中",
                  value: stages.data?.plan ?? 0,
                  color: "var(--st-p)",
                },
                {
                  label: "执行中",
                  value: stages.data?.doing ?? 0,
                  color: "var(--st-d)",
                },
                {
                  label: "待检查",
                  value: stages.data?.reviewable ?? 0,
                  color: "var(--st-c)",
                },
                {
                  label: "改进项",
                  value: stages.data?.actionsOpen ?? 0,
                  color: "var(--st-a)",
                },
              ]}
            />
            {(closure.data?.needsCloseCount ?? 0) > 0 && (
              <button
                type="button"
                className="panel__alert"
                onClick={() => navigate("/weekly")}
              >
                <strong>{closure.data?.needsCloseCount}</strong> 条执行中事项需要收口
                <span aria-hidden="true">→</span>
              </button>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
