import { useEffect, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import {
  Alert,
  Button,
  DatePicker,
  Empty,
  Flex,
  Input,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { isoWeekStart, type Item, type ItemStatus, type Priority } from "@pdca/shared";
import { ApiError, api, type ListItemsParams } from "../api/client";
import { ItemPeek } from "../components/ItemPeek";
import { PageHeader } from "../components/PageHeader";
import { invalidateItemViews } from "../lib/cache";
import { useDebouncedValue } from "../lib/hooks";
import { formatDue } from "../lib/format";
import { STATUS_TEXT } from "../lib/labels";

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

const STATUS_COLOR: Record<ItemStatus, string> = {
  plan: "blue",
  doing: "green",
  done: "default",
};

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
  const [peekId, setPeekId] = useState<number | null>(null);

  useEffect(() => {
    setTag(urlTag);
  }, [urlTag]);

  const setLens = (value: string): void => {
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

  const columns: ColumnsType<Item> = [
    {
      title: "事项",
      dataIndex: "title",
      render: (_, item) => (
        <div className="cell-title">
          {item.priority === 1 && <span className="pri-dot" title="高优先级" />}
          <Tooltip title={item.goal}>
            <Button
              type="link"
              className="cell-title__text"
              onClick={(event) => {
                event.stopPropagation();
                setPeekId(item.id);
              }}
            >
              {item.title}
            </Button>
          </Tooltip>
        </div>
      ),
    },
    {
      title: "阶段",
      dataIndex: "status",
      width: 92,
      render: (status: ItemStatus, item) =>
        item.archivedAt !== null ? (
          <Tag>已归档</Tag>
        ) : (
          <Tag color={STATUS_COLOR[status]}>{STATUS_TEXT[status]}</Tag>
        ),
    },
    {
      title: "截止",
      dataIndex: "dueAt",
      width: 156,
      render: (_, item) => {
        const due = formatDue(item.dueAt);
        if (item.archivedAt !== null || item.status === "done") {
          return <Typography.Text type={due.overdue ? "danger" : "secondary"}>{due.text}</Typography.Text>;
        }
        return (
          <span onClick={(event) => event.stopPropagation()}>
            <DatePicker
              variant="borderless"
              size="small"
              showTime={{ format: "HH:mm" }}
              format={due.overdue ? "MM-DD HH:mm" : "MM-DD HH:mm"}
              value={item.dueAt ? dayjs(item.dueAt) : null}
              placeholder="无截止"
              allowClear
              className={due.overdue ? "due-picker due-picker--late" : "due-picker"}
              onChange={(value) =>
                dueMutation.mutate({ id: item.id, dueAt: value ? value.valueOf() : null })
              }
            />
          </span>
        );
      },
    },
    {
      title: "标签",
      dataIndex: "tags",
      width: 190,
      render: (_, item) =>
        item.tags.length === 0 ? (
          <Typography.Text type="secondary">—</Typography.Text>
        ) : (
          <span onClick={(event) => event.stopPropagation()} className="cell-tags">
            {item.tags.map((value) => (
              <Tag key={value} bordered={false} onClick={() => chooseTag(value)}>
                #{value}
              </Tag>
            ))}
          </span>
        ),
    },
  ];

  return (
    <Flex vertical gap={14}>
      <PageHeader
        title="全部事项"
        note="一个事项列表，按阶段筛选；点标签可只看同类，截止日期可直接改。"
        onQuickAdd={onQuickAdd}
      />

      <Flex className="items-toolbar" wrap gap={10} align="center" justify="space-between">
        <Tabs
          activeKey={lens}
          onChange={setLens}
          items={LENSES.map((option) => ({ key: option.value, label: option.label }))}
        />
        <Space wrap size={8}>
          <Input
            allowClear
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="搜索标题或预期结果"
            aria-label="搜索事项"
            style={{ width: 220 }}
          />
          {lens !== "check" && (
            <>
              <Select
                value={range}
                onChange={setRange}
                options={RANGE_OPTIONS}
                aria-label="按时间筛选"
                style={{ width: 110 }}
              />
              <Select
                value={sort}
                onChange={setSort}
                options={SORT_OPTIONS}
                aria-label="排序方式"
                style={{ width: 110 }}
              />
            </>
          )}
          <Select
            value={priority === null ? "all" : String(priority)}
            onChange={(value) =>
              setPriority(value === "all" ? null : (Number(value) as Priority))
            }
            aria-label="按优先级筛选"
            style={{ width: 118 }}
            options={[
              { value: "all", label: "全部优先级" },
              { value: "1", label: "高" },
              { value: "2", label: "中" },
              { value: "3", label: "低" },
            ]}
          />
        </Space>
      </Flex>

      {error && <Alert type="error" showIcon message={error} closable onClose={() => setError(null)} />}

      <div className="items-table-wrap">
        <Table<Item>
          rowKey="id"
          size="middle"
          className="items-table"
          columns={columns}
          dataSource={items}
          loading={pending}
          pagination={false}
          rowClassName={() => "row"}
          onRow={(item) => ({
            onClick: () => setPeekId(item.id),
          })}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  lens === "check"
                    ? "暂无到期事项，执行中事项到截止日后会进入这里。"
                    : "没有符合条件的事项，可调整筛选条件。"
                }
              />
            ),
          }}
        />
        {!pending && !queryError && lens !== "check" && listQuery.hasNextPage && (
          <div className="items-more">
            <Button
              onClick={() => void listQuery.fetchNextPage()}
              loading={listQuery.isFetchingNextPage}
            >
              加载更多
            </Button>
          </div>
        )}
      </div>

      {peekId !== null && <ItemPeek itemId={peekId} onClose={() => setPeekId(null)} />}
    </Flex>
  );
}