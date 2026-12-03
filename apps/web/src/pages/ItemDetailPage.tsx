import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  App,
  Button,
  Card,
  Collapse,
  Descriptions,
  Dropdown,
  Flex,
  List,
  Space,
  Steps,
  Tag,
  Typography,
} from "antd";
import { ArrowLeftOutlined, DownOutlined } from "@ant-design/icons";
import { api } from "../api/client";
import { ItemEditDialog } from "../components/ItemEditDialog";
import { LogForm } from "../components/LogForm";
import { ReviewForm } from "../components/ReviewForm";
import { ItemLogPanel } from "../components/ItemLogPanel";
import { ActorLabel } from "../components/ActorLabel";
import { formatDue, formatTime } from "../lib/format";
import { OUTCOME_TEXT, PRIORITY_TEXT, STATUS_TEXT } from "../lib/labels";
import { useItemActions } from "../lib/item-actions";

/**
 * 任务详情 = 一个任务的完整戴明环。
 * 左侧固定 P 预期 / D 新记录 / C 检查 / A 改进，右侧执行记录独立滚动。
 */
export function ItemDetailPage() {
  const params = useParams<{ id: string }>();
  const itemId = Number(params.id ?? "");
  const validId = Number.isInteger(itemId) && itemId > 0;
  const navigate = useNavigate();
  const location = useLocation();
  const { message } = App.useApp();
  const [actionError, setActionError] = useState<string | null>(null);
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);

  const detail = useQuery({
    queryKey: ["item", itemId],
    queryFn: () => api.item(itemId),
    enabled: validId,
  });

  const {
    start: startMutation,
    archive: archiveMutation,
    restore: restoreMutation,
  } = useItemActions({ itemId, onError: setActionError });

  useEffect(() => {
    setReviewNotice(null);
  }, [itemId]);

  useEffect(() => {
    if (!detail.data) return;
    const target = location.hash === "#check" ? "check" : location.hash === "#log" ? "log" : null;
    if (target) {
      document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [detail.data, location.hash]);

  if (!validId) {
    return (
      <Flex vertical gap={8}>
        <Typography.Text>事项不存在。</Typography.Text>
        <Link to="/">返回今日</Link>
      </Flex>
    );
  }
  if (detail.isPending) return <Typography.Text type="secondary">正在载入事项。</Typography.Text>;
  if (detail.isError) {
    return (
      <Flex vertical gap={8}>
        <Typography.Text type="danger">{detail.error.message}</Typography.Text>
        <Link to="/">返回今日</Link>
      </Flex>
    );
  }

  const item = detail.data;
  const due = formatDue(item.dueAt);
  const archived = item.archivedAt !== null;
  const current = archived ? -1 : item.status === "plan" ? 0 : item.status === "doing" ? 1 : 3;

  const reviewDisabledHint = archived
    ? "已归档事项不可检查。"
    : item.status === "plan"
      ? "需先开始执行，再提交检查。"
      : item.status === "done"
        ? "事项已完成，无需再次检查。"
        : undefined;

  function goBack(): void {
    if (window.history.length > 1) navigate(-1);
    else navigate("/items");
  }

  function handleArchive(): void {
    archiveMutation.mutate(undefined, {
      onSuccess: () => {
        message.open({
          type: "success",
          duration: 6,
          content: (
            <span>
              已归档{" "}
              <Button
                type="link"
                size="small"
                onClick={() =>
                  restoreMutation.mutate(undefined, {
                    onSuccess: () => void message.success("已恢复"),
                  })
                }
              >
                撤销
              </Button>
            </span>
          ),
        });
      },
    });
  }

  return (
    <Flex vertical gap={14} className="item-detail-page">
      <Button type="text" icon={<ArrowLeftOutlined />} onClick={goBack} style={{ alignSelf: "flex-start" }}>
        返回
      </Button>

      <Flex justify="space-between" align="flex-start" gap={16} wrap>
        <div style={{ minWidth: 0 }}>
          <Typography.Title level={3} style={{ margin: 0 }}>
            {item.title}
          </Typography.Title>
          <Space size={8} wrap style={{ marginTop: 8 }} className="item-head__meta">
            <Tag color={item.status === "doing" ? "green" : item.status === "plan" ? "blue" : "default"}>
              {STATUS_TEXT[item.status]}
            </Tag>
            <Tag>{PRIORITY_TEXT[item.priority]}</Tag>
            <Typography.Text type={due.overdue ? "danger" : "secondary"}>{due.text}</Typography.Text>
            <Typography.Text type="secondary">创建于 {formatTime(item.createdAt)}</Typography.Text>
            {item.carriedFromItemId !== null && (
              <Link to={`/items/${item.carriedFromItemId}`}>承接自 #{item.carriedFromItemId}</Link>
            )}
            {item.tags.map((tag) => (
              <Tag key={tag} bordered={false}>
                #{tag}
              </Tag>
            ))}
            {archived && <Tag color="default">已归档</Tag>}
          </Space>
        </div>

        <Space className="item-head__actions">
          {item.status === "plan" && !archived && (
            <Button type="primary" loading={startMutation.isPending} onClick={() => startMutation.mutate()}>
              开始执行
            </Button>
          )}
          {item.status === "doing" && !archived && (
            <Button type="primary" onClick={() => document.getElementById("check")?.scrollIntoView({ behavior: "smooth" })}>
              去检查
            </Button>
          )}
          {archived && (
            <Button loading={restoreMutation.isPending} onClick={() => restoreMutation.mutate()}>
              恢复
            </Button>
          )}
          {item.status === "done" && !archived && <Tag color="green">已完成 · 已封存</Tag>}
          {!archived && item.status !== "done" && (
            <Dropdown
              trigger={["click"]}
              menu={{
                items: [
                  { key: "edit", label: "编辑事项" },
                  { key: "archive", label: "归档", danger: true },
                ],
                onClick: ({ key }) => {
                  if (key === "edit") setEditOpen(true);
                  if (key === "archive") handleArchive();
                },
              }}
            >
              <Button>
                更多 <DownOutlined />
              </Button>
            </Dropdown>
          )}
        </Space>
      </Flex>

      {actionError && <Alert type="error" showIcon message={actionError} closable onClose={() => setActionError(null)} />}

      <Steps
        size="small"
        responsive={false}
        current={current}
        items={[
          { title: "计划", description: "预期结果" },
          { title: "执行", description: "过程记录" },
          { title: "检查", description: "对照结果" },
          { title: "改进", description: "沉淀转化" },
        ]}
      />

      <div className="detail-layout">
        <div className="detail-layout__left">
          <Card
            size="small"
            className="detail-card"
            title={
              <Space>
                <Tag color="blue">P</Tag>预期结果
              </Space>
            }
            extra={
              <Button type="link" size="small" onClick={() => setEditOpen(true)}>
                编辑
              </Button>
            }
          >
            {item.goal ? (
              <Typography.Paragraph style={{ margin: 0 }}>{item.goal}</Typography.Paragraph>
            ) : (
              <Typography.Text type="secondary">未填写预期结果，点击右上角“编辑”补充完成标准。</Typography.Text>
            )}
          </Card>

          <Card
            id="log"
            size="small"
            className="detail-card"
            title={
              <Space>
                <Tag color="green">D</Tag>新增执行记录
              </Space>
            }
          >
            {archived ? (
              <Typography.Text type="secondary">已归档，执行记录已封存。</Typography.Text>
            ) : item.status === "doing" ? (
              <LogForm itemId={item.id} />
            ) : item.status === "plan" ? (
              <Typography.Text type="secondary">事项开始执行后方可添加执行记录。</Typography.Text>
            ) : (
              <Typography.Text type="secondary">事项已完成，执行记录已封存。</Typography.Text>
            )}
          </Card>

      <Card
        id="check"
        size="small"
        title={
          <Space>
            <Tag color="gold">C</Tag>检查
          </Space>
        }
        extra={
          <Space>
            {due.overdue && item.status === "doing" && !archived && <Tag color="red">已逾期，待检查</Tag>}
            <Typography.Text type="secondary">{item.reviews.length}</Typography.Text>
          </Space>
        }
        className="detail-card"
      >
        <Typography.Text
          type="secondary"
          ellipsis={{ tooltip: item.goal ?? "未填写预期结果" }}
          style={{ display: "block", marginBottom: 12 }}
        >
          对照：{item.goal ?? "未填写预期结果"}
        </Typography.Text>

        {item.status === "doing" && !archived ? (
          <ReviewForm
            item={item}
            disabled={reviewDisabledHint !== undefined}
            disabledHint={reviewDisabledHint}
            onSuccess={setReviewNotice}
          />
        ) : item.status === "plan" ? (
          <Typography.Text type="secondary">{reviewDisabledHint}</Typography.Text>
        ) : null}

        {reviewNotice && (
          <Alert
            type="success"
            showIcon
            closable
            message={reviewNotice}
            onClose={() => setReviewNotice(null)}
            style={{ marginBottom: 8 }}
          />
        )}

        {item.reviews.length > 0 && (
          <Collapse
            ghost
            size="small"
            defaultActiveKey={item.status === "done" ? ["reviews"] : undefined}
            style={{ marginTop: item.status === "doing" ? 8 : 0 }}
            items={[
              {
                key: "reviews",
                label: `历史检查 ${item.reviews.length}`,
                children: (
                  <List
                    dataSource={item.reviews}
                    renderItem={(review) => (
                      <List.Item>
                        <Flex vertical gap={6} style={{ width: "100%" }}>
                          <Space>
                            <Tag color={review.achieved ? "green" : "red"}>
                              {review.achieved
                                ? "达成"
                                : review.outcome
                                  ? `未达成 · ${OUTCOME_TEXT[review.outcome]}`
                                  : "未达成 · 处置未记录"}
                            </Tag>
                            <Typography.Text type="secondary">{formatTime(review.createdAt)}</Typography.Text>
                            <ActorLabel actor={review.createdBy} prefix="检查人 " />
                          </Space>
                          <Descriptions
                            size="small"
                            column={1}
                            items={[
                              { key: "evidence", label: "实际结果", children: review.evidence ?? "—" },
                              { key: "gap", label: "偏差", children: review.gap ?? "—" },
                              { key: "reason", label: "原因", children: review.reason ?? "—" },
                              { key: "next", label: "下一步", children: review.nextAction ?? "—" },
                            ]}
                          />
                        </Flex>
                      </List.Item>
                    )}
                  />
                ),
              },
            ]}
          />
        )}
      </Card>

      {item.actions.length > 0 && (
        <Card
          size="small"
          title={
            <Space>
              <Tag color="red">A</Tag>改进项
            </Space>
          }
          extra={<Typography.Text type="secondary">{item.actions.length}</Typography.Text>}
          className="detail-card"
        >
          <List
            dataSource={item.actions}
            renderItem={(action) => (
              <List.Item
                actions={[
                  action.convertedToItemId === null ? (
                    <Tag key="pending">待转换</Tag>
                  ) : (
                    <Link key="done" to={`/items/${action.convertedToItemId}`}>
                      <Tag color="green">已转为事项</Tag>
                    </Link>
                  ),
                ]}
              >
                <List.Item.Meta
                  title={<Typography.Text>{action.content}</Typography.Text>}
                  description={
                    <Space size={10}>
                      <ActorLabel actor={action.createdBy} prefix="记录人 " />
                      <Typography.Text type="secondary">{formatTime(action.createdAt)}</Typography.Text>
                    </Space>
                  }
                />
              </List.Item>
            )}
          />
        </Card>
      )}
        </div>

        <ItemLogPanel item={item} editable={!archived && item.status === "doing"} />
      </div>

      {editOpen && <ItemEditDialog item={item} onClose={() => setEditOpen(false)} />}
    </Flex>
  );
}
