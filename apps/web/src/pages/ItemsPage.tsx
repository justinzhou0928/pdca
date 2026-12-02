import { useEffect, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import dayjs from "dayjs";
import { isoWeekStart, type Item, type ItemStatus, type Priority } from "@pdca/shared";
import { ApiError, api, type ListItemsParams } from "../api/client";
import { ItemCard } from "../components/ItemCard";
import { QueryState } from "../components/QueryState";
import { PageHeader } from "../components/PageHeader";
import { invalidateItemViews } from "../lib/cache";
import { useDebouncedValue } from "../lib/hooks";

type Lens = "all" | "plan" | "doing" | "check" | "done" | "archived";
type RangeFilter = "all" | "week" | "month" | "older";
type Sort = NonNullable<ListItemsParams["sort"]>;

const LENSES: Array<{ value: Lens; label: string }> = [
  { value: "all", label: "全部" },
  { value: "plan", label: "计划中" },
  { value: "doing", label: "执行中" },
  { value: "check", label: "待检查" },
  { value: "done", label: "已完成" },
  { value: "archived", label: "已归档" },
];

const RANGE_OPTIONS: Array<{ value: RangeFilter; label: string }> = [
  { value: "all", label: "全部时间" },
  { value: "week", label: "本周" },
  { value: "month", label: "本月" },
  { value: "older", label: "更早" },
];

const SORT_OPTIONS: Array<{ value: Sort; label: string }> = [
  { value: "updated", label: "最近修改" },
  { value: "due", label: "截止时间" },
  { value: "priority", label: "优先级" },
];

function isLens(value: string | null): value is Lens {
  return LENSES.some((lens) => lens.value === value);
}

function buildParams(
  lens: Lens,
  range: RangeFilter,
  keyword: string,
  sort: Sort,
  priority: Priority | null,
  tag: string,
): ListItemsParams {
  const params: ListItemsParams = { sort };
  const trimmed = keyword.trim();
  if (trimmed.length > 0) params.q = trimmed;
  if (priority !== null) params.priority = priority;
  if (tag) params.tag = tag;

  if (lens === "archived") {
    params.archived = "only";
  } else if (lens === "all") {
    params.archived = "include";
  } else if (lens !== "check") {
    params.archived = "exclude";
    params.status = lens as ItemStatus;
  }

  if (range === "week") {
    params.from = isoWeekStart(Date.now());
  } else if (range === "month") {
    params.from = dayjs().startOf("month").valueOf();
  } else if (range === "older") {
    params.to = dayjs().startOf("month").valueOf() - 1;
  }

  return params;
}

export function ItemsPage({ onQuickAdd }: { onQuickAdd: () => void }) {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawStage = searchParams.get("stage");
  const lens: Lens = isLens(rawStage) ? rawStage : "all";
  const urlTag = searchParams.get("tag") ?? "";

  const [keyword, setKeyword] = useState("");
  const debouncedKeyword = useDebouncedValue(keyword);
  const [range, setRange] = useState<RangeFilter>("all");
  const [sort, setSort] = useState<Sort>("updated");
  const [priority, setPriority] = useState<Priority | null>(null);
  const [tag, setTag] = useState(urlTag);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTag(urlTag);
  }, [urlTag]);

  const setLens = (value: Lens): void => {
    const next = new URLSearchParams(searchParams);
    if (value === "all") next.delete("stage");
    else next.set("stage", value);
    setSearchParams(next, { replace: true });
  };

  const chooseTag = (value: string): void => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set("tag", value);
    else next.delete("tag");
    setTag(value);
    setSearchParams(next, { replace: true });
  };

  const params = buildParams(lens, range, debouncedKeyword, sort, priority, tag);
  const listQuery = useInfiniteQuery({
    queryKey: ["items", "list", JSON.stringify(params)],
    queryFn: ({ pageParam }) =>
      api.listItemsPage({ ...params, cursor: pageParam ?? undefined }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: lens !== "check",
  });

  const checkQuery = useQuery({
    queryKey: ["dashboard", "check-queue"],
    queryFn: api.checkQueue,
    enabled: lens === "check",
  });

  const startMutation = useMutation({
    mutationFn: api.startItem,
    onSuccess: () => {
      setError(null);
      invalidateItemViews(queryClient);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "操作失败，请重试"),
  });

  const dueMutation = useMutation({
    mutationFn: (input: { id: number; dueAt: number | null }) =>
      api.updateItem(input.id, { dueAt: input.dueAt }),
    onSuccess: () => {
      setError(null);
      invalidateItemViews(queryClient);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "改期失败，请重试"),
  });

  const keywordLower = debouncedKeyword.trim().toLowerCase();
  const checkItems: Item[] = (checkQuery.data ?? [])
    .map((entry) => entry.item)
    .filter((item) => {
      if (tag && !item.tags.includes(tag)) return false;
      if (priority !== null && item.priority !== priority) return false;
      if (
        keywordLower &&
        !item.title.toLowerCase().includes(keywordLower) &&
        !(item.goal ?? "").toLowerCase().includes(keywordLower)
      ) {
        return false;
      }
      return true;
    });
  const listItems = listQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const items = lens === "check" ? checkItems : listItems;
  const pending = lens === "check" ? checkQuery.isPending : listQuery.isPending;
  const queryError = lens === "check" ? checkQuery.isError : listQuery.isError;

  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const key = dayjs(item.updatedAt).format("YYYY 年 M 月");
    const bucket = groups.get(key);
    if (bucket) bucket.push(item);
    else groups.set(key, [item]);
  }

  return (
    <div className="page">
      <PageHeader
        title="全部事项"
        note="一个事项列表，按阶段筛选；点标签可只看同类，截止日期可直接点开修改。"
        onQuickAdd={onQuickAdd}
      />

      <div className="toolbar">
        <div className="lens-tabs" role="tablist" aria-label="阶段筛选">
          {LENSES.map((option) => (
            <button
              key={option.value}
              type="button"
              role="tab"
              aria-selected={lens === option.value}
              className={lens === option.value ? "lens-tab lens-tab--on" : "lens-tab"}
              onClick={() => setLens(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="filters">
        <input
          className="filters__search"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          placeholder="搜索标题或预期结果"
          aria-label="搜索事项"
        />
        {lens !== "check" && (
          <>
            <select
              className="filters__select"
              value={range}
              onChange={(event) => setRange(event.target.value as RangeFilter)}
              aria-label="按时间筛选"
            >
              {RANGE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <select
              className="filters__select"
              value={sort}
              onChange={(event) => setSort(event.target.value as Sort)}
              aria-label="排序方式"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </>
        )}
        <select
          className="filters__select"
          value={priority === null ? "" : String(priority)}
          onChange={(event) =>
            setPriority(event.target.value ? (Number(event.target.value) as Priority) : null)
          }
          aria-label="按优先级筛选"
        >
          <option value="">全部优先级</option>
          <option value="1">高</option>
          <option value="2">中</option>
          <option value="3">低</option>
        </select>
          <span className="filters__count">{items.length} 条</span>
        </div>
      </div>

      {error && <p className="error">{error}</p>}

      <div className="list-panel">
        <header className="list-panel__head">
          <span className="list-panel__title">
            {LENSES.find((option) => option.value === lens)?.label ?? "全部"}
          </span>
          <span className="list-panel__count">{items.length} 条结果</span>
          {tag && (
            <button type="button" className="tag-chip" onClick={() => chooseTag("")}>
              #{tag} <span aria-hidden="true">×</span>
            </button>
          )}
          <span className="list-panel__hint">点标签可只看同类，截止日期可直接点开修改</span>
        </header>

        {!pending && !queryError && items.length > 0 && (
          <div className="table-head" aria-hidden="true">
            <span>事项</span>
            <span>阶段</span>
            <span>截止</span>
            <span>标签</span>
            <span className="table-head__actions">操作</span>
          </div>
        )}

      {pending || queryError ? (
        <QueryState
          query={lens === "check" ? checkQuery : listQuery}
          loading="正在加载事项。"
        />
      ) : items.length === 0 ? (
        <p className="section__empty section__empty--panel">
          {lens === "check"
            ? "暂无到期事项。执行中事项到达截止日后将进入待检查。"
            : "没有符合条件的事项，可调整筛选条件或清空搜索。"}
        </p>
      ) : lens === "check" ? (
        <div className="list-rows">
          {items.map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              showStatus
              showCheck
              variant="table"
              onEditDue={(id, dueAt) => dueMutation.mutate({ id, dueAt })}
              onTag={chooseTag}
            />
          ))}
        </div>
      ) : (
        <div className="month-groups">
          {Array.from(groups.entries()).map(([month, monthItems]) => (
            <section key={month} className="month-group">
              <header className="month-group__head">
                <h2 className="month-group__title">{month}</h2>
                <span className="month-group__count">
                  {String(monthItems.length).padStart(2, "0")}
                </span>
              </header>
              {monthItems.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  showStatus
                  showArchived
                  showCheck
                  showLog
                  variant="table"
                  onStart={(id) => startMutation.mutate(id)}
                  starting={startMutation.isPending && startMutation.variables === item.id}
                  onEditDue={
                    lens === "done" || lens === "archived"
                      ? undefined
                      : (id, dueAt) => dueMutation.mutate({ id, dueAt })
                  }
                  onTag={chooseTag}
                />
              ))}
            </section>
          ))}
        </div>
      )}
      </div>

      {lens !== "check" && listQuery.hasNextPage && (
        <div className="load-more">
          <button
            type="button"
            className="btn btn--line btn--sm"
            onClick={() => void listQuery.fetchNextPage()}
            disabled={listQuery.isFetchingNextPage}
          >
            {listQuery.isFetchingNextPage ? "加载中" : "加载更多"}
          </button>
        </div>
      )}
    </div>
  );
}
