import { useEffect, useState } from "react";
import { Button, Divider, Form, Input, List, Modal, Select, Space, Tag, Typography, message } from "antd";
import { projectsApi, type ProjectDetail, type ProjectSummary } from "../api/projects";

interface Props {
  open: boolean;
  project: ProjectSummary | null;
  onClose: () => void;
  onChanged: (project: ProjectSummary) => void;
}

export function ProjectDialog({ open, project, onClose, onChanged }: Props) {
  const [form] = Form.useForm<{ name: string; visibility: "private" | "shared" }>();
  const [inviteForm] = Form.useForm<{ email: string; role: "editor" | "viewer" }>();
  const [createForm] = Form.useForm<{ name: string }>();
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const creating = !project;
  const isOwner = project?.role === "owner";

  useEffect(() => {
    if (!open) return;
    setDetail(null);
    if (creating) {
      createForm.resetFields();
      return;
    }
    form.setFieldsValue({ name: project.name, visibility: project.visibility });
    void projectsApi.detail(project.id).then(setDetail).catch((error: Error) => message.error(error.message));
  }, [open, project, creating, form, createForm]);

  async function handleCreate(values: { name: string }): Promise<void> {
    setBusy(true);
    try {
      const created = await projectsApi.create(values.name.trim());
      onChanged(created);
      onClose();
    } catch (error) {
      message.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(values: { name: string; visibility: "private" | "shared" }): Promise<void> {
    if (!project) return;
    setBusy(true);
    try {
      const updated = await projectsApi.update(project.id, {
        name: values.name.trim(),
        visibility: values.visibility,
      });
      onChanged(updated);
      const next = await projectsApi.detail(project.id);
      setDetail(next);
      message.success("项目已更新");
    } catch (error) {
      message.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleInvite(values: { email: string; role: "editor" | "viewer" }): Promise<void> {
    if (!project) return;
    setBusy(true);
    try {
      await projectsApi.invite(project.id, values.email.trim(), values.role);
      inviteForm.resetFields();
      setDetail(await projectsApi.detail(project.id));
      message.success("成员已添加");
    } catch (error) {
      message.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(memberId: string): Promise<void> {
    if (!project) return;
    try {
      await projectsApi.removeMember(project.id, memberId);
      setDetail(await projectsApi.detail(project.id));
    } catch (error) {
      message.error((error as Error).message);
    }
  }

  return (
    <Modal
      open={open}
      title={creating ? "新建项目" : "项目设置"}
      onCancel={onClose}
      footer={null}
      destroyOnHidden
      width={560}
    >
      {creating ? (
        <Form form={createForm} layout="vertical" onFinish={(values) => void handleCreate(values)}>
          <Form.Item name="name" label="项目名称" rules={[{ required: true, message: "请输入项目名称" }]}>
            <Input placeholder="例如：Q4 交付改进" maxLength={100} />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={busy} block>
            创建私有项目
          </Button>
        </Form>
      ) : (
        <Space direction="vertical" size={16} style={{ width: "100%" }}>
          <Form form={form} layout="vertical" onFinish={(values) => void handleSave(values)} disabled={!isOwner}>
            <Form.Item name="name" label="项目名称" rules={[{ required: true, message: "请输入项目名称" }]}>
              <Input maxLength={100} />
            </Form.Item>
            <Form.Item name="visibility" label="可见性">
              <Select
                options={[
                  { value: "private", label: "私有（仅自己）" },
                  { value: "shared", label: "共享（指定成员）" },
                ]}
              />
            </Form.Item>
            {isOwner && (
              <Button type="primary" htmlType="submit" loading={busy}>
                保存
              </Button>
            )}
          </Form>

          <Divider style={{ margin: 0 }}>成员</Divider>
          <List
            size="small"
            dataSource={detail?.members ?? []}
            locale={{ emptyText: "暂无成员" }}
            renderItem={(member) => (
              <List.Item
                actions={
                  isOwner && member.role !== "owner"
                    ? [
                        <Button key="remove" type="link" danger size="small" onClick={() => void handleRemove(member.id)}>
                          移除
                        </Button>,
                      ]
                    : undefined
                }
              >
                <List.Item.Meta
                  title={
                    <Space>
                      <span>{member.email}</span>
                      <Tag color={member.role === "owner" ? "gold" : member.role === "editor" ? "blue" : "default"}>
                        {member.role}
                      </Tag>
                      {!member.userId && <Tag>待登录</Tag>}
                    </Space>
                  }
                />
              </List.Item>
            )}
          />

          {isOwner && (
            <Form form={inviteForm} layout="inline" onFinish={(values) => void handleInvite(values)} initialValues={{ role: "viewer" }}>
              <Form.Item name="email" rules={[{ required: true, type: "email", message: "请输入邮箱" }]} style={{ flex: 1 }}>
                <Input placeholder="成员邮箱" />
              </Form.Item>
              <Form.Item name="role">
                <Select
                  style={{ width: 100 }}
                  options={[
                    { value: "editor", label: "可编辑" },
                    { value: "viewer", label: "只读" },
                  ]}
                />
              </Form.Item>
              <Button type="primary" htmlType="submit" loading={busy}>
                添加
              </Button>
            </Form>
          )}

          {!isOwner && (
            <Typography.Text type="secondary">只有项目所有者可以修改项目或管理成员。</Typography.Text>
          )}
        </Space>
      )}
    </Modal>
  );
}