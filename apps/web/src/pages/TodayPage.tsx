import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Button,
  Card,
  Col,
  Empty,
  Flex,
  List,
  Progress,
  Row,
  Statistic,
  Tag,
  Typography,
} from "antd";
import { RightOutlined } from "@ant-design/icons";
import type { Item } from "@pdca/shared";
import { api } from "../api/client";
import { ItemPeek } from "../components/ItemPeek";
import { PageHeader } from "../components/PageHeader";
import { formatDue } from "../lib/format";

function QueueRow({ item, onOpen }: { item: Item; onOpen: (id: number) => void }) {
  const due = formatDue(item.dueAt);
  return (
    <List.Item className="queue-row" onClick={() => onOpen(item.id)}>
      <div className="queue-row__main">
        <span className={`queue-row__dot queue-row__dot--${item.status}`} />
        <div className="queue-row__text">
          <Typography.Text strong>{item.title}</Typography.Text>
          <div className="queue-row__meta">
            <Typography.Text type={due.overdue ? "danger" : "secondary"}>
              {due.text}
            </Typography.Text>
            {item.status === "doing" && <Tag color="green">执行中</Tag>}
            {item.priority === 1 && <Tag color="red">高</Tag>}
            {item.tags.map((tag) => (
              <Tag key={tag} bordered={false}>
                #{tag}
              </Tag>
            ))}
          </div>
        </div>
      </div>
      <RightOutlined className="queue-row__chev" />
    </List.Item>
  );
}

function QueueGroup({
  title,
  items,
  onOpen,
  alert,
}: {
  title: string;
  items: Item[];
  onOpen: (id: number) => void;
  alert?: boolean;
}) {
  if (items.length === 0) return null;
  return (
    <section className="queue-group">
      <div className="queue-group__head">
        <Typography.Text className={alert ? "queue-group__title queue-group__title--alert" : "queue-group__title"}>
          {title}
        </Typography.Text>
        <Typography.Text type="secondary">{items.length}</Typography.Text>
      </div>
      <List
        dataSource={items}
        renderItem={(item) => <QueueRow item={item} onOpen={onOpen} />}
        split={false}
      />
    </section>
  );
}

export function TodayPage({ onQuickAdd }: { onQuickAdd: () => void }) {
  const navigate = useNavigate();
  const [peekId, setPeekId] = useState<number | null>(null);

  const dashboard = useQuery({ queryKey: ["dashboard", "today"], queryFn: api.today });
  const checkQueue = useQuery({ queryKey: ["dashboard", "check-queue"], queryFn: api.checkQueue });
  const stages = useQuery({ queryKey: ["dashboard", "stages"], queryFn: api.stages });
  const closure = useQuery({ queryKey: ["dashboard", "closure"], queryFn: api.closure });

  if (dashboard.isPending) {
    return <Typography.Text type="secondary">正在载入今日事项。</Typography.Text>;
  }
  if (dashboard.isError) {
    return (
      <Flex vertical gap={8}>
        <Typography.Text type="danger">今日视图加载失败：{dashboard.error.message}</Typography.Text>
        <Button size="small" onClick={() => void dashboard.refetch()}>
          重试
        </Button>
      </Flex>
    );
  }

  const data = dashboard.data;
  const checkItems = (checkQueue.data ?? []).map((entry) => entry.item);
  const checkIds = new Set(checkItems.map((item) => item.id));
  const doingOnly = data.doing.filter((item) => !checkIds.has(item.id));
  const totalToday =
    data.overdue.length + checkItems.length + data.dueToday.length + data.unscheduled.length + doingOnly.length;

  const weekly = closure.data?.week;
  const achieveRate =
    weekly && weekly.reviews > 0 ? Math.round((weekly.achieved / weekly.reviews) * 100) : 0;

  const stageRows = [
    { label: "计划中", value: stages.data?.plan ?? 0, color: "#4b7bec" },
    { label: "执行中", value: stages.data?.doing ?? 0, color: "#0e9f6e" },
    { label: "待检查", value: stages.data?.reviewable ?? 0, color: "#dd8a1f" },
    { label: "改进项", value: stages.data?.actionsOpen ?? 0, color: "#d4563f" },
  ];
  const stageMax = Math.max(1, stageRows.reduce((sum, row) => sum + row.value, 0));
  const isEmpty = totalToday === 0;

  return (
    <Flex vertical gap={14}>
      <PageHeader
        title="今日总览"
        note="先处理逾期与待检查；需要时新建事项。"
        onQuickAdd={onQuickAdd}
      />

      <Row gutter={[10, 10]}>
        <Col xs={12} sm={8} xl={{ flex: "1 1 0" }}>
          <Card size="small" className="stat-card stat-card--alert">
            <Statistic title="逾期" value={data.overdue.length} valueStyle={{ color: "#d1412e" }} />
            <Typography.Text type="secondary">需要今天优先处理</Typography.Text>
          </Card>
        </Col>
        <Col xs={12} sm={8} xl={{ flex: "1 1 0" }}>
          <Card size="small" className="stat-card stat-card--warn">
            <Statistic title="待检查" value={checkItems.length} valueStyle={{ color: "#dd8a1f" }} />
            <Typography.Text type="secondary">到期需收口</Typography.Text>
          </Card>
        </Col>
        <Col xs={12} sm={8} xl={{ flex: "1 1 0" }}>
          <Card size="small" className="stat-card stat-card--info">
            <Statistic title="今日到期" value={data.dueToday.length} />
            <Typography.Text type="secondary">按计划今天完成</Typography.Text>
          </Card>
        </Col>
        <Col xs={12} sm={8} xl={{ flex: "1 1 0" }}>
          <Card size="small" className="stat-card stat-card--ok">
            <Statistic title="执行中" value={doingOnly.length} valueStyle={{ color: "#0e9f6e" }} />
            <Typography.Text type="secondary">正在推进</Typography.Text>
          </Card>
        </Col>
        <Col xs={24} sm={8} xl={{ flex: "1 1 0" }}>
          <Card size="small" className="stat-card">
            <Statistic title="未排期" value={data.unscheduled.length} />
            <Typography.Text type="secondary">计划中，尚未定时</Typography.Text>
          </Card>
        </Col>
      </Row>

      <Row gutter={[12, 12]}>
        <Col xs={24} xl={16}>
          <Card
            title="今日队列"
            extra={<Typography.Text type="secondary">{totalToday} 条</Typography.Text>}
            className="panel-card"
          >
            {isEmpty ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="今天没有到期或待检查的事项。"
              />
            ) : (
              <div className="queue">
                <QueueGroup title="逾期" items={data.overdue} onOpen={setPeekId} alert />
                <QueueGroup title="待检查" items={checkItems} onOpen={setPeekId} alert />
                <QueueGroup title="未排期" items={data.unscheduled} onOpen={setPeekId} />
                <QueueGroup title="今日到期" items={data.dueToday} onOpen={setPeekId} />
                <QueueGroup title="执行中" items={doingOnly} onOpen={setPeekId} />
              </div>
            )}
          </Card>
        </Col>

        <Col xs={24} xl={8}>
          <Flex vertical gap={12}>
            <Card
              size="small"
              title="本周闭环"
              extra={
                <Button type="link" size="small" onClick={() => navigate("/weekly")}>
                  周回顾 →
                </Button>
              }
            >
              <Flex align="center" gap={16}>
                <Progress type="circle" percent={achieveRate} size={104} />
                <Flex vertical gap={6} className="week-facts">
                  <Typography.Text type="secondary">计划 {weekly?.planned ?? 0}</Typography.Text>
                  <Typography.Text type="secondary">执行 {weekly?.logs ?? 0}</Typography.Text>
                  <Typography.Text type="secondary">检查 {weekly?.reviews ?? 0}</Typography.Text>
                </Flex>
              </Flex>
            </Card>

            <Card size="small" title="阶段负载" extra={<Typography.Text type="secondary">实时</Typography.Text>}>
              <Flex vertical gap={10}>
                {stageRows.map((row) => (
                  <div key={row.label} className="stage-row">
                    <Typography.Text type="secondary">{row.label}</Typography.Text>
                    <Progress
                      percent={Math.round((row.value / stageMax) * 100)}
                      showInfo={false}
                      strokeColor={row.color}
                      size="small"
                    />
                    <Typography.Text>{row.value}</Typography.Text>
                  </div>
                ))}
              </Flex>
              {(closure.data?.needsCloseCount ?? 0) > 0 && (
                <Button
                  type="link"
                  danger
                  size="small"
                  className="stage-alert"
                  onClick={() => navigate("/weekly")}
                >
                  {closure.data?.needsCloseCount} 条执行中事项需要收口 →
                </Button>
              )}
            </Card>
          </Flex>
        </Col>
      </Row>

      {peekId !== null && <ItemPeek itemId={peekId} onClose={() => setPeekId(null)} />}
    </Flex>
  );
}