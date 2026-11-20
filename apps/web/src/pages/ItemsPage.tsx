import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import type { Item, ItemStatus } from "@pdca/shared";
import { api, type ListItemsParams } from "../api/client";
import { ItemCard } from "../components/ItemCard";

type StatusFilter = "all" | ItemStatus | "archived";
type RangeFilter = "all" | "week" | "month" | "older";

const STATUS_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: "all", label: "全部状态" },
  { value: "plan", label: "计划中" },
  { value: "doing", label: "进行中" },
  { value: "done", label: "已完成" },
  { value: "archived", label: "已归档" },
];

const RANGE_OPTIONS: Array<{ value: RangeFilter; label: string }> = [
  { value: "all", label: "全部时间" },
  { value: "week", label: "本周" },
  { value: "month", label: "本月" },
  { value: "older", label: "更早" },
];

function buildParams(status: StatusFilter, range: RangeFilter, keyword: string): ListItemsParams {
  const params: ListItemsParams = {};
  const trimmed = keyword.trim();

  if (trimmed.length > 0) params.q = trimmed;

  if (status === "archived") {
    params.archived = "only";
  } else if (status === "all") {
    params.archived = "include";
  } else {
    params.archived = "exclude";
    params.status = status;
  }

  if (range === "week") {
    params.from = dayjs()
      .subtract((dayjs().day() + 6) % 7, "day")
      .startOf("day")
      .valueOf();
  } else if (range === "month") {
    params.from = dayjs().startOf("month").valueOf();
  } else if (range === "older") {
    params.to = dayjs().startOf("month").valueOf() - 1;
  }

  return params;
}

export function ItemsPage() {
  const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [range, setRange] = useState<RangeFilter>("all");

  const params = buildParams(status, range, keyword);

  const query = useQuery({
    queryKey: ["items", "list", JSON.stringify(params)],
    queryFn: () => api.listItems(params),
  });

  const items = query.data ?? [];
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
        <p className="page__note">含已归档；按最近改动排序，可搜索标题与预期结果。</p>
      </header>

      <div className="filters">
        <input
          className="filters__search"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          placeholder="搜索标题或预期结果"
          aria-label="搜索事项"
        />
        <select
          className="filters__select"
          value={status}
          onChange={(event) => setStatus(event.target.value as StatusFilter)}
          aria-label="按状态筛选"
        >
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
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
        <span className="filters__count">{items.length} 条</span>
      </div>

      {query.isPending ? (
        <p className="state-text">正在加载事项。</p>
      ) : query.isError ? (
        <p className="state-text">加载失败：{query.error.message}</p>
      ) : items.length === 0 ? (
        <p className="section__empty">没有符合条件的事项。试试放宽时间范围，或清空搜索。</p>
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
    </div>
  );
}
