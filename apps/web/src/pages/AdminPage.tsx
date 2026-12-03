import { useState } from "react";
import {
  Alert,
  Button,
  Card,
  Col,
  Form,
  Input,
  Modal,
  Popconfirm,
  Row,
  Space,
  Statistic,
  Table,
  Tabs,
  Tag,
  Typography,
  message,
} from "antd";
import { SafetyCertificateOutlined, SwapOutlined } from "@ant-design/icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import {
  adminApi,
  type AdminAudit,
  type AdminProject,
  type AdminUser,
} from "../api/admin";

export function AdminPage() {
  const queryClient = useQueryClient();
  const [transfer, setTransfer] = useState<AdminProject | null>(null);
  const [transferForm] = Form.useForm<{ email: string }>();
  const [busy, setBusy] = useState(false);

  const overview = useQuery({ queryKey: ["admin", "overview"], queryFn: adminApi.overview });
  const users = useQuery({ queryKey: ["admin", "users"], queryFn: adminApi.users });
  const projects = useQuery({ queryKey: ["admin", "projects"], queryFn: adminApi.projects });
  const audit = useQuery({ queryKey: ["admin", "audit"], queryFn: adminApi.audit });

  async function refresh(): Promise<void> {
    await queryClient.invalidateQueries({ queryKey: ["admin"] });
  }

  async function setArchived(project: AdminProject, archived: boolean): Promise<void> {
    setBusy(true);
    try {
      await adminApi.setArchived(project.id, archived);
      await refresh();
      message.success(archived ? "项目已归档" : "项目已恢复");
    } catch (error) {
      message.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submitTransfer(): Promise<void> {
    if (!transfer) return;
    const values = await transferForm.validateFields();
    setBusy(true);
    try {
      await adminApi.transfer(transfer.id, values.email.trim());
      setTransfer(null);
      transferForm.resetFields();
      await refresh();
      message.success("项目所有者已转让");
    } catch (error) {
      message.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const userColumns = [
    { title: "邮箱", dataIndex: "email", key: "email" },
    { title: "姓名", dataIndex: "name", key: "name" },
    {
      title: "平台角色",
      dataIndex: "role",
      key: "role",
      render: (role: string | null) => (role === "admin" ? <Tag color="gold">管理员</Tag> : <Tag>用户</Tag>),
    },
    { title: "项目数", dataIndex: "projectCount", key: "projectCount", width: 90 },
    {
      title: "创建时间",
      dataIndex: "createdAt",
      key: "createdAt",
      render: (value: number) => dayjs(value).format("YYYY-MM-DD HH:mm"),
    },
  ];

  const projectColumns = [
    {
      title: "项目",
      dataIndex: "name",
      key: "name",
      render: (name: string, project: AdminProject) => (
        <Space>
          <span>{name}</span>
          {project.visibility === "shared" && <Tag color="blue">共享</Tag>}
          {project.archived && <Tag>已归档</Tag>}
        </Space>
      ),
    },
    { title: "所有者", dataIndex: "ownerEmail", key: "ownerEmail" },
    { title: "成员", dataIndex: "memberCount", key: "memberCount", width: 80 },
    {
      title: "更新时间",
      dataIndex: "updatedAt",
      key: "updatedAt",
      render: (value: number) => dayjs(value).format("YYYY-MM-DD HH:mm"),
    },
    {
      title: "操作",
      key: "actions",
      width: 210,
      render: (_: unknown, project: AdminProject) => (
        <Space size={4}>
          <Button size="small" icon={<SwapOutlined />} onClick={() => setTransfer(project)}>
            转让
          </Button>
          <Popconfirm
            title={project.archived ? "恢复这个项目？" : "归档这个项目？"}
            description={project.archived ? "成员将重新看到该项目。" : "归档后成员暂时看不到项目，可恢复。"}
            onConfirm={() => void setArchived(project, !project.archived)}
          >
            <Button size="small" danger={!project.archived} loading={busy}>
              {project.archived ? "恢复" : "归档"}
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const auditColumns = [
    {
      title: "时间",
      dataIndex: "createdAt",
      key: "createdAt",
      width: 150,
      render: (value: number) => dayjs(value).format("MM-DD HH:mm"),
    },
    { title: "操作者", dataIndex: "actorEmail", key: "actorEmail" },
    { title: "动作", dataIndex: "action", key: "action" },
    {
      title: "目标",
      key: "target",
      render: (_: unknown, row: AdminAudit) => `${row.targetType}:${row.targetId.slice(0, 8)}`,
    },
  ];

  return (
    <div className="admin-page">
      <div className="page-head">
        <div>
          <Typography.Title level={3} style={{ margin: 0 }}>
            平台管理
          </Typography.Title>
          <Typography.Text type="secondary">
            仅展示用户与项目元数据，不读取事项、执行记录或检查正文。
          </Typography.Text>
        </div>
      </div>

      <Alert
        type="info"
        showIcon
        icon={<SafetyCertificateOutlined />}
        message="平台管理员不等于项目成员"
        description="这里不能进入别人的项目，也不能查看业务内容；日常业务权限仍由项目 owner 授予。"
        style={{ marginBottom: 16 }}
      />

      <Row gutter={12} style={{ marginBottom: 16 }}>
        <Col xs={12} md={6}>
          <Card size="small"><Statistic title="用户" value={overview.data?.users ?? 0} /></Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small"><Statistic title="活跃项目" value={overview.data?.projects ?? 0} /></Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small"><Statistic title="共享项目" value={overview.data?.sharedProjects ?? 0} /></Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small"><Statistic title="已归档项目" value={overview.data?.archivedProjects ?? 0} /></Card>
        </Col>
      </Row>

      <Tabs
        items={[
          {
            key: "projects",
            label: "项目",
            children: (
              <Table<AdminProject>
                rowKey="id"
                size="small"
                loading={projects.isLoading}
                dataSource={projects.data ?? []}
                columns={projectColumns}
                pagination={{ pageSize: 20, hideOnSinglePage: true }}
              />
            ),
          },
          {
            key: "users",
            label: "用户",
            children: (
              <Table<AdminUser>
                rowKey="id"
                size="small"
                loading={users.isLoading}
                dataSource={users.data ?? []}
                columns={userColumns}
                pagination={{ pageSize: 20, hideOnSinglePage: true }}
              />
            ),
          },
          {
            key: "audit",
            label: "操作记录",
            children: (
              <Table<AdminAudit>
                rowKey="id"
                size="small"
                loading={audit.isLoading}
                dataSource={audit.data ?? []}
                columns={auditColumns}
                pagination={{ pageSize: 20, hideOnSinglePage: true }}
              />
            ),
          },
        ]}
      />

      <Modal
        open={!!transfer}
        title={`转让项目：${transfer?.name ?? ""}`}
        onCancel={() => setTransfer(null)}
        onOk={() => void submitTransfer()}
        okText="确认转让"
        confirmLoading={busy}
        destroyOnHidden
      >
        <Form form={transferForm} layout="vertical">
          <Form.Item
            name="email"
            label="新所有者邮箱"
            rules={[{ required: true, type: "email", message: "请输入已登录过的用户邮箱" }]}
          >
            <Input placeholder="new-owner@example.com" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}