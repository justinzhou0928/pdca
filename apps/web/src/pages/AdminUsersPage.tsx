import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { Alert, App, Button, Card, Dropdown, Flex, Input, Table, Tag, Typography } from "antd";
import { MoreOutlined, PlusOutlined } from "@ant-design/icons";
import { adminListUsers, adminUnbanUser, type AdminUserRow } from "../api/auth";
import { AdminAuditPanel } from "../components/AdminAuditPanel";
import { useDebouncedValue } from "../lib/hooks";
import {
  BanUserDialog,
  CreateUserDialog,
  DeleteUserDialog,
  ResetPasswordDialog,
} from "../components/AdminUserDialogs";

type DialogState =
  | { kind: "create" }
  | { kind: "reset" | "ban" | "delete"; row: AdminUserRow }
  | null;
type Feedback = { kind: "ok" | "error"; text: string } | null;

/**
 * 账号管理：高频的浏览与维护占主体，低频的创建收进页头主按钮 + 弹窗。
 * 行内操作收进行尾菜单，避免一排按钮争夺视觉权重。
 */
export function AdminUsersPage() {
  const { message } = App.useApp();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const queryClient = useQueryClient();

  const users = useQuery({
    queryKey: ["admin-users", debouncedSearch],
    queryFn: () => adminListUsers(debouncedSearch.trim() || undefined),
  });

  const rows = users.data?.users ?? [];
  const total = users.data?.total ?? rows.length;
  const bannedCount = rows.filter((row) => row.banned).length;

  async function handleUnban(row: AdminUserRow): Promise<void> {
    const error = await adminUnbanUser(row.id);
    if (error) {
      setFeedback({ kind: "error", text: error });
      void message.error(error);
      return;
    }
    setFeedback({ kind: "ok", text: `已启用 ${row.email}` });
    void users.refetch();
    void queryClient.invalidateQueries({ queryKey: ["admin-audit"] });
  }

  function done(text: string): void {
    setDialog(null);
    setFeedback({ kind: "ok", text });
    void message.success(text);
    void users.refetch();
    void queryClient.invalidateQueries({ queryKey: ["admin-audit"] });
  }

  return (
    <Flex vertical gap={14}>
      <Flex justify="space-between" align="flex-start" gap={16} wrap>
        <div>
          <Typography.Title level={3} style={{ margin: 0 }}>
            账号管理
          </Typography.Title>
          <Typography.Text type="secondary">
            自助注册已关闭。新账号创建后自动开通个人空间；删除有数据的空间需要二次确认。
          </Typography.Text>
        </div>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setDialog({ kind: "create" })}>
          创建账号
        </Button>
      </Flex>

      {feedback && (
        <Alert
          type={feedback.kind === "ok" ? "success" : "error"}
          showIcon
          closable
          message={feedback.text}
          onClose={() => setFeedback(null)}
        />
      )}
      {users.data?.message && <Alert type="error" showIcon message={users.data.message} />}

      <Card size="small" className="panel-card">
        <Flex gap={12} align="center" wrap style={{ marginBottom: 12 }}>
          <Input.Search
            allowClear
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="按姓名或邮箱搜索"
            aria-label="搜索账号"
            style={{ width: 280 }}
          />
          <Typography.Text type="secondary">
            共 {total} 个账号{bannedCount > 0 ? ` · 已禁用 ${bannedCount}` : ""}
          </Typography.Text>
        </Flex>

        <Table<AdminUserRow>
          rowKey="id"
          size="middle"
          rowClassName={() => "row"}
          loading={users.isPending}
          dataSource={rows}
          pagination={false}
          locale={{ emptyText: "没有匹配的账号。" }}
          columns={[
            {
              title: "姓名",
              dataIndex: "name",
              render: (name: string, row) => (
                <Typography.Text strong delete={row.banned}>
                  {name}
                </Typography.Text>
              ),
            },
            { title: "邮箱", dataIndex: "email", render: (email: string) => <Typography.Text>{email}</Typography.Text> },
            {
              title: "角色",
              width: 110,
              render: (_, row) => (row.role === "admin" ? <Tag color="blue">平台管理员</Tag> : <Tag>成员</Tag>),
            },
            {
              title: "状态",
              width: 100,
              render: (_, row) => (row.banned ? <Tag color="red">已禁用</Tag> : <Tag color="green">正常</Tag>),
            },
            {
              title: "加入时间",
              width: 120,
              render: (_, row) => (
                <Typography.Text type="secondary">
                  {row.createdAt ? dayjs(row.createdAt).format("YYYY.MM.DD") : "—"}
                </Typography.Text>
              ),
            },
            {
              title: "",
              width: 64,
              align: "right",
              render: (_, row) => (
                <Dropdown
                  trigger={["click"]}
                  menu={{
                    items: [
                      { key: "reset", label: "重置密码" },
                      { key: "ban", label: row.banned ? "启用账号" : "禁用账号" },
                      { type: "divider" },
                      { key: "delete", label: "删除账号", danger: true },
                    ],
                    onClick: ({ key }) => {
                      if (key === "reset") setDialog({ kind: "reset", row });
                      else if (key === "ban") {
                        if (row.banned) void handleUnban(row);
                        else setDialog({ kind: "ban", row });
                      } else if (key === "delete") setDialog({ kind: "delete", row });
                    },
                  }}
                >
                  <Button type="text" icon={<MoreOutlined />}>
                    更多
                  </Button>
                </Dropdown>
              ),
            },
          ]}
        />
      </Card>

      <AdminAuditPanel />

      {dialog?.kind === "create" && <CreateUserDialog onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.kind === "ban" && (
        <BanUserDialog row={dialog.row} onClose={() => setDialog(null)} onDone={done} />
      )}
      {dialog?.kind === "reset" && (
        <ResetPasswordDialog row={dialog.row} onClose={() => setDialog(null)} onDone={done} />
      )}
      {dialog?.kind === "delete" && (
        <DeleteUserDialog row={dialog.row} onClose={() => setDialog(null)} onDone={done} />
      )}
    </Flex>
  );
}