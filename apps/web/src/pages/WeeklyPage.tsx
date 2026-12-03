import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Button,
  Card,
  Col,
  Collapse,
  Descriptions,
  Empty,
  Flex,
  Progress,
  Row,
  Statistic,
  Table,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import ReactEChartsCore from "echarts-for-react/lib/core";
import * as echarts from "echarts/core";
import { BarChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import dayjs from "dayjs";
import isoWeek from "dayjs/plugin/isoWeek.js";
import { api } from "../api/client";
import { formatDue, formatTime } from "../lib/format";
import { OUTCOME_TEXT } from "../lib/labels";
import { PageHeader } from "../components/PageHeader";
import { ActorLabel } from "../components/ActorLabel";

dayjs.extend(isoWeek);
echarts.use([BarChart, GridComponent, TooltipComponent, CanvasRenderer]);

const REASON_TEXT: Record<string, string> = {
  overdue: "已过期",
  noLog: "无执行记录",
};

function toWeekParam(ms: number): string {
  const day = dayjs(ms);
  return `${day.isoWeekYear()}-W${String(day.isoWeek()).padStart(2, "0")}`;
}

export function WeeklyPage({ onQuickAdd }: { onQuickAdd: () => void }) {
  const [week, setWeek] = useState<string | undefined>(undefined);
  const query = useQuery({
    queryKey: ["dashboard", "weekly", week ?? "current"],
    queryFn: () => api.weekly(week),
  });
  const closure = useQuery({ queryKey: ["dashboard", "closure"], queryFn: api.closure });
  const stages = useQuery({ queryKey: ["dashboard", "stages"], queryFn: api.stages });

  if (query.isPending) {
    return <Typography.Text type="secondary">正在汇总本周检查。</Typography.Text>;
  }
  if (query.isError) {
    return <Typography.Text type="danger">周回顾加载失败：{query.error.message}</Typography.Text>;
  }

  const data = query.data;
  const rateNumber =
    data.counts.reviews === 0 ? 0 : Math.round((data.counts.achieved / data.counts.reviews) * 100);
  const periodStart = dayjs(data.period.from);
  const previousWeek = periodStart.subtract(7, "day");
  const nextWeek = periodStart.add(7, "day");
  const canGoNext = nextWeek.valueOf() <= dayjs().valueOf();
  const isCurrent = week === undefined;
  const needsClose = closure.data?.needsClose ?? [];
  const openActions = closure.data?.openActions ?? [];
  const hasVolume =
    data.counts.planned + data.counts.logs + data.counts.reviews + data.counts.achieved > 0;

  const closeColumns: ColumnsType<(typeof needsClose)[number]> = [
    {
      title: "事项",
      dataIndex: ["item", "title"],
      render: (_, entry) => <Link to={`/items/${entry.item.id}`}>{entry.item.title}</Link>,
    },
    {
      title: "原因",
      width: 160,
      render: (_, entry) => (
        <Flex gap={4} wrap>
          {entry.reasons.map((reason) => (
            <Tag color="red" key={reason}>
              {REASON_TEXT[reason]}
            </Tag>
          ))}
        </Flex>
      ),
    },
    {
      title: "截止",
      width: 120,
      render: (_, entry) => {
        const due = formatDue(entry.item.dueAt);
        return <Typography.Text type={due.overdue ? "danger" : "secondary"}>{due.text}</Typography.Text>;
      },
    },
    {
      title: "操作",
      width: 96,
      align: "right",
      render: (_, entry) => (
        <Link to={`/items/${entry.item.id}#check`}>
          <Button size="small">去收口</Button>
        </Link>
      ),
    },
  ];

  const actionColumns: ColumnsType<(typeof openActions)[number]> = [
    { title: "改进项", dataIndex: "content", render: (text) => <Typography.Text>{text}</Typography.Text> },
    {
      title: "来源事项",
      width: 220,
      render: (_, action) => <Link to={`/items/${action.itemId}`}>{action.itemTitle}</Link>,
    },
    {
      title: "记录时间",
      width: 120,
      render: (_, action) => (
        <Typography.Text type="secondary">{formatTime(action.createdAt)}</Typography.Text>
      ),
    },
    {
      title: "操作",
      width: 96,
      align: "right",
      render: () => (
        <Link to="/act">
          <Button size="small">去处理</Button>
        </Link>
      ),
    },
  ];

  return (
    <Flex vertical gap={14}>
      <PageHeader
        title="周回顾"
        onQuickAdd={onQuickAdd}
      />

      <Flex gap={8} align="center" wrap>
        <Button onClick={() => setWeek(toWeekParam(previousWeek.valueOf()))}>← 上一周</Button>
        <Button type="link" onClick={() => setWeek(undefined)}>
          本周
        </Button>
        <Button disabled={!canGoNext} onClick={() => setWeek(toWeekParam(nextWeek.valueOf()))}>
          下一周 →
        </Button>
        <Typography.Text type="secondary">
          {data.week} · {periodStart.format("MM.DD")} 至 {dayjs(data.period.to).format("MM.DD")}
        </Typography.Text>
      </Flex>

      <Row gutter={[10, 10]}>
        <Col xs={12} xl={{ flex: "1 1 0" }}>
          <Card size="small" className="stat-card">
            <Statistic title="新增计划" value={data.counts.planned} />
            <Typography.Text type="secondary">本周进入 P 阶段</Typography.Text>
          </Card>
        </Col>
        <Col xs={12} xl={{ flex: "1 1 0" }}>
          <Card size="small" className="stat-card">
            <Statistic title="执行记录" value={data.counts.logs} />
            <Typography.Text type="secondary">D 阶段流水</Typography.Text>
          </Card>
        </Col>
        <Col xs={12} xl={{ flex: "1 1 0" }}>
          <Card size="small" className="stat-card">
            <Statistic title="检查" value={data.counts.reviews} />
            <Typography.Text type="secondary">C 阶段收口</Typography.Text>
          </Card>
        </Col>
        <Col xs={12} xl={{ flex: "1 1 0" }}>
          <Card size="small" className="stat-card">
            <Statistic
              title="达成率"
              value={rateNumber}
              suffix="%"
              valueStyle={{ color: rateNumber >= 60 ? "#0e9f6e" : "#d1412e" }}
            />
            <Typography.Text type="secondary">
              {data.counts.achieved} / {data.counts.reviews} 达成
            </Typography.Text>
          </Card>
        </Col>
      </Row>

      <Row gutter={[12, 12]}>
        <Col xs={24} xl={15}>
          <Card size="small" title="闭环节奏" extra={<Typography.Text type="secondary">计划 → 执行 → 检查 → 达成</Typography.Text>}>
            {hasVolume ? (
              <ReactEChartsCore
              echarts={echarts}
              style={{ height: 160 }}
              option={{
                grid: { left: 8, right: 8, top: 18, bottom: 8, containLabel: true },
                tooltip: { trigger: "axis" },
                xAxis: {
                  type: "category",
                  data: ["计划", "执行", "检查", "达成"],
                  axisTick: { show: false },
                  axisLine: { lineStyle: { color: "#e5e8ef" } },
                },
                yAxis: {
                  type: "value",
                  minInterval: 1,
                  splitLine: { lineStyle: { color: "#eef0f4" } },
                  axisLabel: { color: "#6b7383" },
                },
                series: [
                  {
                    type: "bar",
                    data: [
                      { value: data.counts.planned, itemStyle: { color: "#4b7bec" } },
                      { value: data.counts.logs, itemStyle: { color: "#0e9f6e" } },
                      { value: data.counts.reviews, itemStyle: { color: "#dd8a1f" } },
                      { value: data.counts.achieved, itemStyle: { color: "#4b57e0" } },
                    ],
                    barWidth: 44,
                    itemStyle: { borderRadius: [4, 4, 0, 0] },
                    label: { show: true, position: "top", color: "#414958" },
                  },
                ],
              }}
            />
            ) : (
              <Flex align="center" justify="center" style={{ height: 160 }}>
                <Typography.Text type="secondary">本周还没有计划或执行数据。</Typography.Text>
              </Flex>
            )}
          </Card>
        </Col>
        <Col xs={24} xl={9}>
          <Card size="small" title="达成质量" extra={<Typography.Text type="secondary">{data.week}</Typography.Text>}>
            <Flex align="center" gap={20}>
              <Progress type="circle" percent={rateNumber} size={104} />
              <Flex vertical gap={6}>
                <Typography.Text>达成 {data.counts.achieved}</Typography.Text>
                <Typography.Text type="secondary">
                  未达成 {Math.max(0, data.counts.reviews - data.counts.achieved)}
                </Typography.Text>
                <Typography.Text type="secondary">改进项 {stages.data?.actionsOpen ?? 0}</Typography.Text>
              </Flex>
            </Flex>
          </Card>
        </Col>
      </Row>

      {isCurrent && (
        <Card
          size="small"
          title="需要收口"
          extra={<Tag color={needsClose.length > 0 ? "red" : "default"}>{needsClose.length}</Tag>}
        >
          {needsClose.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有需要收口的事项。" />
          ) : (
            <Table
              rowKey={(entry) => entry.item.id}
              size="small"
              pagination={false}
              columns={closeColumns}
              dataSource={needsClose}
            />
          )}
        </Card>
      )}

      {isCurrent && (
        <Card
          size="small"
          title="A 待转化"
          extra={<Tag>{openActions.length}</Tag>}
        >
          {openActions.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有待转化的改进项。" />
          ) : (
            <Table
              rowKey="id"
              size="small"
              pagination={false}
              columns={actionColumns}
              dataSource={openActions}
            />
          )}
        </Card>
      )}

      <Card
        size="small"
        title="逐条检查"
        extra={<Tag>{data.reviews.length}</Tag>}
      >
        {data.reviews.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="本周暂无检查记录。">
            <Link to="/items?stage=doing">
              <Button size="small">去执行中事项</Button>
            </Link>
          </Empty>
        ) : (
          <Collapse
            ghost
            defaultActiveKey={data.reviews[0] ? [String(data.reviews[0].review.id)] : []}
            items={data.reviews.map((entry) => ({
              key: String(entry.review.id),
              label: (
                <Flex gap={10} align="center" wrap>
                  <Tag color={entry.review.achieved ? "green" : "red"}>
                    {entry.review.achieved
                      ? "达成"
                      : entry.review.outcome
                        ? `未达成 · ${OUTCOME_TEXT[entry.review.outcome]}`
                        : "未达成"}
                  </Tag>
                  <Typography.Text strong>{entry.item.title}</Typography.Text>
                  <Typography.Text type="secondary">{formatTime(entry.review.createdAt)}</Typography.Text>
                  <ActorLabel actor={entry.review.createdBy} prefix="检查人 " />
                </Flex>
              ),
              children: (
                <Flex vertical gap={10}>
                  <Descriptions
                    size="small"
                    column={1}
                    items={[
                      { key: "evidence", label: "实际结果", children: entry.review.evidence ?? "—" },
                      { key: "gap", label: "偏差", children: entry.review.gap ?? "—" },
                      { key: "reason", label: "原因", children: entry.review.reason ?? "—" },
                      { key: "next", label: "下一步", children: entry.review.nextAction ?? "—" },
                    ]}
                  />
                  <Link to={`/items/${entry.item.id}`}>打开事项 →</Link>
                </Flex>
              ),
            }))}
          />
        )}
      </Card>
    </Flex>
  );
}
