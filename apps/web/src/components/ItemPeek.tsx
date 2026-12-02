import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { App, Button, DatePicker, Drawer, Form, Input, InputNumber, Space, Statistic, Steps, Tag, Timeline, Typography } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import type { Item } from "@pdca/shared";
import { ApiError, api } from "../api/client";
import { formatDue, formatTime } from "../lib/format";
import { STATUS_TEXT } from "../lib/labels";
import { invalidateItemViews } from "../lib/cache";
import { ItemEditDialog } from "./ItemEditDialog";

const STEP_ITEMS = [
  { title: "P 计划" },
  { title: "D 执行" },
  { title: "C 检查" },
  { title: "A 改进" },
];

type LogValues = { content: string; when: Dayjs; minutes?: number | null };

/** 任务子菜单：Ant Design Drawer + Steps + Timeline，动作随阶段变化。 */
export function ItemPeek({ itemId, onClose }: { itemId: number; onClose: () => void }) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [form] = Form.useForm<LogValues>();
  const [editOpen, setEditOpen] = useState(false);

  const detail = useQuery({
    queryKey: ["item", itemId],
    queryFn: () => api.item(itemId),
  });

  const item: Item | undefined = detail.data;
  const archived = item ? item.archivedAt !== null : false;
  const status = item?.status ?? "plan";
  const current = archived ? 3 : status === "plan" ? 0 : status === "doing" ? 1 : 3;

  const action = useMutation({
    mutationFn: (kind: "start" | "archive" | "restore") =>
      kind === "start" ? api.startItem(itemId) : kind === "archive" ? api.archiveItem(itemId) : api.restoreItem(itemId),
    onSuccess: (_data, kind) => {
      invalidateItemViews(queryClient, itemId);
      if (kind !== "start") onClose();
      else void message.success("已开始执行");
    },
    onError: (error) => {
      void message.error(error instanceof ApiError ? error.message : "操作失败，请重试");
    },
  });

  const addLog = useMutation({
    mutationFn: (values: LogValues) =>
      api.addLog(itemId, {
        content: values.content.trim(),
        minutes: values.minutes ?? null,
        createdAt: values.when.valueOf(),
      }),
    onSuccess: () => {
      form.resetFields();
      form.setFieldValue("when", dayjs());
      invalidateItemViews(queryClient, itemId);
      void message.success("已添加记录");
    },
    onError: (error) => {
      void message.error(error instanceof ApiError ? error.message : "记录失败，请重试");
    },
  });

  useEffect(() => {
    form.setFieldValue("when", dayjs());
  }, [form]);

  const due = item ? formatDue(item.dueAt) : null;

  const logItems = useMemo(
    () =>
      (detail.data?.logs ?? []).map((log) => ({
        key: log.id,
        children: (
          <div className="peek-log">
            <div className="peek-log__body">
              <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                {formatTime(log.createdAt)}
              </Typography.Text>
              <span>{log.content}</span>
            </div>
            {log.minutes !== null && <em>{log.minutes} 分钟</em>}
          </div>
        ),
      })),
    [detail.data?.logs],
  );

  return (
    <Drawer
      open
      onClose={onClose}
      width={620}
      rootClassName="peek-drawer"
      title={
        <span className="peek-title">
          <Typography.Text type="secondary">任务 #{itemId}</Typography.Text>
          <Typography.Title level={5} style={{ margin: "2px 0 0" }}>
            {item?.title ?? "正在载入…"}
          </Typography.Title>
        </span>
      }
      footer={
        <div className="peek-foot">
          {item && status === "plan" && !archived && (
            <Button type="primary" onClick={() => action.mutate("start")} loading={action.isPending}>
              开始执行
            </Button>
          )}
          {item && status === "doing" && !archived && (
            <Button
              type="primary"
              onClick={() => {
                onClose();
                navigate(`/items/${itemId}#check`);
              }}
            >
              去检查
            </Button>
          )}
          {archived && (
            <Button onClick={() => action.mutate("restore")} loading={action.isPending}>
              恢复
            </Button>
          )}
          <span className="peek-foot__gap" />
          {item && !archived && status !== "done" && (
            <>
              <Button type="text" onClick={() => setEditOpen(true)}>
                编辑事项
              </Button>
              <Button danger type="text" onClick={() => action.mutate("archive")}>
                归档
              </Button>
            </>
          )}
          <Button
            type="link"
            onClick={() => {
              onClose();
              navigate(`/items/${itemId}`);
            }}
          >
            完整详情 →
          </Button>
        </div>
      }
    >
      {!item ? (
        <Typography.Text type="secondary">正在载入…</Typography.Text>
      ) : (
        <>
        <div className="peek-body">
          <Space size={[4, 4]} wrap>
            <Tag color={status === "doing" ? "green" : status === "done" ? "default" : "blue"}>
              {STATUS_TEXT[status]}
            </Tag>
            {archived && <Tag>已归档</Tag>}
            {item.priority === 1 && <Tag color="red">高优先级</Tag>}
            {due && <Tag color={due.overdue ? "red" : "default"}>{due.text}</Tag>}
            {item.tags.map((tag) => (
              <Tag key={tag}>#{tag}</Tag>
            ))}
          </Space>

          <Steps size="small" responsive={false} current={current} items={STEP_ITEMS} />

          <section className="peek-log-section">
            <Typography.Text type="secondary" className="peek-label">
              预期结果
            </Typography.Text>
            <Typography.Paragraph style={{ margin: "4px 0 0" }}>
              {item.goal ?? "未填写，可在完整详情里补充完成标准。"}
            </Typography.Paragraph>
          </section>

          <section>
            <Typography.Text type="secondary" className="peek-label">
              执行记录 · {detail.data?.logs.length ?? 0}
            </Typography.Text>

            {!archived && status === "doing" ? (
              <Form
                form={form}
                layout="vertical"
                className="peek-log-form"
                onFinish={(values) => addLog.mutate(values)}
              >
                <Form.Item
                  name="content"
                  rules={[{ required: true, message: "记录不能为空" }]}
                >
                  <Input.TextArea rows={3} placeholder="记录执行内容与进展" />
                </Form.Item>
                <Space.Compact block>
                  <Form.Item name="when" noStyle>
                    <DatePicker showTime style={{ width: 168 }} placeholder="执行时间" />
                  </Form.Item>
                  <Form.Item name="minutes" noStyle>
                    <InputNumber min={0} max={1440} placeholder="用时(分)" style={{ width: 100 }} />
                  </Form.Item>
                  <Button type="primary" htmlType="submit" loading={addLog.isPending}>
                    添加
                  </Button>
                </Space.Compact>
              </Form>
            ) : (
              <Typography.Text type="secondary" className="peek-hint">
                {archived
                  ? "已归档，记录只读。"
                  : status === "plan"
                    ? "开始执行后可以记录过程。"
                    : "已完成，记录只读。"}
              </Typography.Text>
            )}

            {logItems.length > 0 ? (
              <Timeline className="peek-timeline" items={logItems} />
            ) : (
              !archived && status === "doing" && (
                <Typography.Text type="secondary" className="peek-hint">
                  还没有执行记录。
                </Typography.Text>
              )
            )}
          </section>

          <Space size={24}>
            <Statistic title="检查" value={detail.data?.reviews.length ?? 0} />
            <Statistic title="改进项" value={detail.data?.actions.length ?? 0} />
          </Space>

          <Typography.Text type="secondary" className="peek-hint">
            创建于 {formatTime(item.createdAt)} · 最近更新 {formatTime(item.updatedAt)}
          </Typography.Text>
        </div>
        {editOpen && <ItemEditDialog item={item} onClose={() => setEditOpen(false)} />}
        </>
      )}
    </Drawer>
  );
}
