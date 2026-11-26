import { useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import dayjs from "dayjs";
import { isoWeekStart, type Item, type ItemStatus } from "@pdca/shared";
import { api, type ListItemsParams } from "../api/client";
import { ItemCard } from "../components/ItemCard";
import { QueryState } from "../components/QueryState";

type Lens = "all" | "plan" | "doing" | "check" | "done" | "archived";
type RangeFilter = "all" | "week" | "month" | "older";

const LENSES: Array<{ value: Lens; label: string }> = [
  { value: "all", label: "全部" },
  { value: "plan", label: "P 计划中" },
  { value: "doing", label: "D 执行中" },
  { value: "check", label: "C 该检查了" },
  { value: "done", label: "已完成" },
  { value: "archived", label: "已归档" },
];

const RANGE_OPTIONS: Array<{ value: RangeFilter; label: string }> = [
  { value: "all", label: "全部时间" },
  { value: "week", label: "本周" },
  { value: "month", label: "本月" },
  { value: "older", label: "更早" },
];

function isLens(value: string | null): value is Lens {
  return LENSES.some((lens) => lens.value === value);
}

function buildParams(lens: Lens, range: RangeFilter, keyword: string): ListItemsParams {
  const params: ListItemsParams = {};
  const trimmed = keyword.trim();
  if (trimmed.length > 0) params.q = trimmed;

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

/**
 * 唯一的事项列表。P·D·C 不再是独立页面，而是这里的"阶段透镜"。
 * C 透镜复用检查队列口径（今天到期/已逾期的执行中事项），其余透镜走分页列表。
 */
export function ItemsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawStage = searchParams.get("stage");
  const lens: Lens = isLens(rawStage) ? rawStage : "all";
  const [keyword, setKeyword] = useState("");
  const [range, setRange] = useState<RangeFilter>("all");

  const setLens = (value: Lens): void => {
    const next = new URLSearchParams(searchParams);
    if (value === "all") next.delete("stage");
    else next.set("stage", value);
    setSearchParams(next, { replace: true });
  };

  const params = buildParams(lens, range, keyword);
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

  const checkItems: Item[] = (checkQuery.data ?? []).map((entry) => entry.item);
  const listItems = listQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const items = lens === "check" ? checkItems : listItems;
  const pending = lens === "check" ? checkQuery.isPending : listQuery.isPending;
  const error = lens === "check" ? checkQuery.isError : listQuery.isError;

  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const key = dayjs(item.updatedAt).format("YYYY 年 M 月");
    const bucket = groups.get(key);
    if (bucket) bucket.push(item);
    else groups.set(key, [item]);
  }

  return (
    <div className="page">
      <header>
        <h1 className="page__title">全部事项</h1>
        <p className="page__note">
          一个列表看全部任务，用阶段透镜切换 P·D·C 视角；按最近改动排序，可搜索标题与预期结果。
        </p>
      </header>

      <div className="lens-tabs" role="tablist" aria-label="阶段透镜">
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
        )}
        <span className="filters__count">已加载 {items.length} 条</span>
      </div>

      {pending || error ? (
        <QueryState
          query={lens === "check" ? checkQuery : listQuery}
          loading="正在加载事项。"
        />
      ) : items.length === 0 ? (
        <p className="section__empty">
          {lens === "check"
            ? "现在没有到期的事项。执行中的事项到了截止日会自动出现在这里。"
            : "没有符合条件的事项。试试放宽时间范围，或清空搜索。"}
        </p>
      ) : lens === "check" ? (
        <div className="stage-cards">
          {items.map((item) => (
            <ItemCard key={item.id} item={item} showStatus />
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
                <ItemCard key={item.id} item={item} showStatus showArchived />
              ))}
            </section>
          ))}
        </div>
      )}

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
