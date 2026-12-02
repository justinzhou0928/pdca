import { Card, Empty, Flex, Table, Tag, Typography } from "antd";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import { adminListAudit } from "../api/auth";

const ACTION_LABELS: Record<string, string> = {
  "user.create": "创建账号",
  "user.ban": "禁用账号",
  "user.unban": "启用账号",
  "user.reset_password": "重置密码",
  "user.revoke_sessions": "撤销会话",
  "user.delete": "删除账号",
};

export function AdminAuditPanel() {
  const audit = useQuery({ queryKey: ["admin-audit"], queryFn: () => adminListAudit(30) });
  const events = audit.data?.events ?? [];

  return (
    <Card
      size="small"
      title="操作日志"
      extra={<Tag>{events.length}</Tag>}
      style={{ marginTop: 12 }}
    >
      <Typography.Paragraph type="secondary" style={{ marginBottom: 12 }}>
        记录平台管理员对账号的成功操作，不包含密码等敏感内容。
      </Typography.Paragraph>
      {audit.data?.message ? (
        <Typography.Text type="danger">{audit.data.message}</Typography.Text>
      ) : (
        <Table
          rowKey="id"
          size="small"
          rowClassName={() => "audit-row"}
          loading={audit.isPending}
          pagination={false}
          dataSource={events}
          locale={{
            emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无管理员操作记录。" />,
          }}
          columns={[
            {
              title: "操作",
              width: 120,
              render: (_, event) => <Tag>{ACTION_LABELS[event.action] ?? event.action}</Tag>,
            },
            {
              title: "对象",
              render: (_, event) => event.targetEmail ?? event.targetUserId ?? "—",
            },
            {
              title: "操作人 / 原因",
              width: 240,
              render: (_, event) => {
                const reason = typeof event.detail.reason === "string" ? event.detail.reason : null;
                return (
                  <Flex vertical>
                    <Typography.Text>{event.actorEmail}</Typography.Text>
                    {reason && <Typography.Text type="secondary">{reason}</Typography.Text>}
                  </Flex>
                );
              },
            },
            {
              title: "时间",
              width: 120,
              render: (_, event) => (
                <Typography.Text type="secondary">
                  {dayjs(event.createdAt).format("MM.DD HH:mm")}
                </Typography.Text>
              ),
            },
          ]}
        />
      )}
    </Card>
  );
}