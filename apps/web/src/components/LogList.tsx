import { useEffect, useState } from "react";
import { App, Button, DatePicker, Empty, Form, Input, InputNumber, List, Modal, Popconfirm, Space, Tag, Typography } from "antd";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import dayjs, { type Dayjs } from "dayjs";
import type { Log } from "@pdca/shared";
import { ApiError, api } from "../api/client";
import { invalidateItemViews } from "../lib/cache";
import { formatTime } from "../lib/format";
import { ActorLabel } from "./ActorLabel";

type EditValues = { content: string; when: Dayjs; minutes?: number | null };

/** 执行记录时间线：Ant Design List，执行中可编辑/删除。 */
export function LogList({
  itemId,
  logs,
  editable,
}: {
  itemId: number;
  logs: Log[];
  editable: boolean;
}) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Log | null>(null);
  const [form] = Form.useForm<EditValues>();

  useEffect(() => {
    if (editing) {
      form.setFieldsValue({
        content: editing.content,
        when: dayjs(editing.createdAt),
        minutes: editing.minutes,
      });
    }
  }, [editing, form]);

  const update = useMutation({
    mutationFn: (values: EditValues) =>
      api.updateLog(itemId, editing!.id, {
        content: values.content.trim(),
        minutes: values.minutes ?? null,
        createdAt: values.when.valueOf(),
      }),
    onSuccess: () => {
      setEditing(null);
      invalidateItemViews(queryClient, itemId);
      void message.success("已保存");
    },
    onError: (error) => {
      void message.error(error instanceof ApiError ? error.message : "保存失败，请重试");
    },
  });

  const remove = useMutation({
    mutationFn: (id: number) => api.deleteLog(itemId, id),
    onSuccess: () => {
      invalidateItemViews(queryClient, itemId);
      void message.success("已删除");
    },
    onError: (error) => {
      void message.error(error instanceof ApiError ? error.message : "删除失败，请重试");
    },
  });

  if (logs.length === 0) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有执行记录" />;
  }

  return (
    <>
      <List
        className="log-list"
        dataSource={logs}
        renderItem={(log) => (
          <List.Item
            actions={
              editable && log.kind !== "node"
                ? [
                    <Button key="edit" type="link" size="small" onClick={() => setEditing(log)}>
                      编辑
                    </Button>,
                    <Popconfirm
                      key="del"
                      title="删除这条记录？"
                      okText="删除"
                      cancelText="取消"
                      onConfirm={() => remove.mutate(log.id)}
                    >
                      <Button type="link" size="small" danger>
                        删除
                      </Button>
                    </Popconfirm>,
                  ]
                : undefined
            }
          >
            <List.Item.Meta
              title={
                <Space size={8}>
                  {log.kind === "node" && (
                    <Tag color="blue" bordered={false}>
                      节点
                    </Tag>
                  )}
                  <Typography.Text type="secondary">{formatTime(log.createdAt)}</Typography.Text>
                  <ActorLabel actor={log.createdBy} prefix={log.kind === "node" ? "操作者 " : "记录人 "} />
                  {log.minutes !== null && <Tag bordered={false}>{log.minutes} 分钟</Tag>}
                </Space>
              }
              description={<Typography.Paragraph style={{ margin: 0 }}>{log.content}</Typography.Paragraph>}
            />
          </List.Item>
        )}
      />

      <Modal
        open={editing !== null}
        title="编辑执行记录"
        okText="保存"
        cancelText="取消"
        confirmLoading={update.isPending}
        onCancel={() => setEditing(null)}
        onOk={() => form.submit()}
        destroyOnClose
      >
        <Form form={form} layout="vertical" onFinish={(values) => update.mutate(values)}>
          <Form.Item name="content" label="执行记录" rules={[{ required: true, message: "记录不能为空" }]}>
            <Input.TextArea rows={3} />
          </Form.Item>
          <Form.Item name="when" label="执行时间" rules={[{ required: true, message: "请选择时间" }]}>
            <DatePicker showTime format="YYYY-MM-DD HH:mm" style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item name="minutes" label="用时（分钟）">
            <InputNumber min={0} max={1440} style={{ width: "100%" }} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
