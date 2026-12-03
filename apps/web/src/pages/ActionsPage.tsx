import { useState } from "react";
import { Link } from "react-router-dom";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Card, Empty, Flex, Table, Tabs, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import type { Actor } from "@pdca/shared";
import { ApiError, api } from "../api/client";
import { formatTime } from "../lib/format";
import { invalidateActionViews } from "../lib/cache";
import { PageHeader } from "../components/PageHeader";
import { ActorLabel } from "../components/ActorLabel";

type Tab = "open" | "converted";
type ActionRow = {
  id: number;
  content: string;
  itemId: number;
  itemTitle: string;
  createdAt: number;
  convertedToItemId: number | null;
  createdBy: Actor | null;
};

export function ActionsPage({ onQuickAdd }: { onQuickAdd: () => void }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("open");
  const [error, setError] = useState<string | null>(null);
  const [lastConverted, setLastConverted] = useState<{
    content: string;
    itemId: number;
    itemTitle: string;
  } | null>(null);

  const query = useInfiniteQuery({
    queryKey: ["actions", tab],
    queryFn: ({ pageParam }) => api.actionsPage(tab, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });

  const stages = useQuery({ queryKey: ["dashboard", "stages"], queryFn: api.stages });

  const convert = useMutation({
    mutationFn: api.convertAction,
    onSuccess: (result) => {
      setError(null);
      setLastConverted({
        content: result.action.content,
        itemId: result.item.id,
        itemTitle: result.item.title,
      });
      invalidateActionViews(queryClient);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "转换失败，请重试"),
  });

  const rows: ActionRow[] = query.data?.pages.flatMap((page) => page.items) ?? [];
  const openCount = stages.data?.actionsOpen ?? 0;
  const convertedCount = stages.data?.actionsConverted ?? 0;

  const columns: ColumnsType<ActionRow> = [
    {
      title: "改进项",
      dataIndex: "content",
      render: (content: string) => <Typography.Text>{content}</Typography.Text>,
    },
    {
      title: "来源事项",
      width: 260,
      render: (_, action) => <Link to={`/items/${action.itemId}`}>{action.itemTitle}</Link>,
    },
    {
      title: "记录人",
      width: 110,
      render: (_, action) => <ActorLabel actor={action.createdBy} />,
    },
    {
      title: "记录时间",
      width: 130,
      render: (_, action) => (
        <Typography.Text type="secondary">{formatTime(action.createdAt)}</Typography.Text>
      ),
    },
    {
      title: "操作",
      width: 120,
      align: "right",
      render: (_, action) =>
        action.convertedToItemId === null ? (
          <Button
            size="small"
            loading={convert.isPending && convert.variables === action.id}
            onClick={() => convert.mutate(action.id)}
          >
            转为事项
          </Button>
        ) : (
          <Link to={`/items/${action.convertedToItemId}`}>
            <Tag color="green">已转为事项</Tag>
          </Link>
        ),
    },
  ];

  const empty =
    tab === "open" ? (
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description="暂无待转化的改进项，检查里填写“经验 / 下一步”会生成。"
      >
        <Link to="/items?stage=doing">
          <Button size="small">去执行中事项</Button>
        </Link>
      </Empty>
    ) : (
      <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无已转化的改进项。">
        <Button size="small" onClick={() => setTab("open")}>
          查看待转化
        </Button>
      </Empty>
    );

  return (
    <Flex vertical gap={14}>
      <PageHeader
        title="改进项"
        note="检查里写下的“经验 / 下一步”会沉淀在这里；转成事项后回到计划，循环才算闭上。"
        onQuickAdd={onQuickAdd}
      />

      {error && <Alert type="error" showIcon message={error} closable onClose={() => setError(null)} />}
      {lastConverted && (
        <Alert
          type="success"
          showIcon
          closable
          onClose={() => setLastConverted(null)}
          message={
            <span>
              已将「{lastConverted.content}」转为{" "}
              <Link to={`/items/${lastConverted.itemId}`}>{lastConverted.itemTitle}</Link>。
            </span>
          }
        />
      )}

      <Card size="small" className="panel-card">
        <Tabs
          activeKey={tab}
          onChange={(key) => setTab(key as Tab)}
          items={[
            { key: "open", label: `待转化 · ${openCount}` },
            { key: "converted", label: `已转化 · ${convertedCount}` },
          ]}
        />
        <Table<ActionRow>
          rowKey="id"
          size="middle"
          rowClassName={() => "action-line"}
          columns={columns}
          dataSource={rows}
          loading={query.isPending}
          pagination={false}
          locale={{ emptyText: empty }}
        />
        {query.isError && (
          <Alert type="error" showIcon message="正在加载改进项失败，请稍后重试。" />
        )}
        {query.hasNextPage && (
          <Flex justify="center" style={{ marginTop: 12 }}>
            <Button onClick={() => void query.fetchNextPage()} loading={query.isFetchingNextPage}>
              加载更多
            </Button>
          </Flex>
        )}
      </Card>
    </Flex>
  );
}
