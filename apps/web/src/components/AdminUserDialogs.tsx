import { useEffect, useState } from "react";
import { Alert, Button, Form, Input, Modal, Typography } from "antd";
import {
  adminBanUser,
  adminCreateUser,
  adminDeleteUser,
  adminPreviewDelete,
  adminResetPassword,
  type AdminUserRow,
  type UserDeletionPreview,
} from "../api/auth";

function Footer({
  onCancel,
  onSubmit,
  busy,
  label,
  danger,
}: {
  onCancel: () => void;
  onSubmit: () => void;
  busy: boolean;
  label: string;
  danger?: boolean;
}) {
  return (
    <>
      <Button onClick={onCancel}>取消</Button>
      <Button type="primary" danger={danger} loading={busy} onClick={onSubmit}>
        {label}
      </Button>
    </>
  );
}

/** 创建账号：低频操作收进弹窗，不再常驻页面顶部。 */
export function CreateUserDialog({ onClose, onDone }: { onClose: () => void; onDone: (text: string) => void }) {
  const [form] = Form.useForm<{ name: string; email: string; password: string }>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(values: { name: string; email: string; password: string }): Promise<void> {
    setBusy(true);
    const message = await adminCreateUser({
      name: values.name.trim(),
      email: values.email.trim(),
      password: values.password,
    });
    setBusy(false);
    if (message) return setError(message);
    onDone(`已创建 ${values.email.trim()}，其个人租户已自动开通`);
  }

  return (
    <Modal open title="创建账号" onCancel={onClose} destroyOnClose footer={null} width={480}>
      <Typography.Paragraph type="secondary">
        创建后自动开通个人空间，账号不支持自助注册。
      </Typography.Paragraph>
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} />}
      <Form form={form} layout="vertical" onFinish={(values) => void submit(values)}>
        <Form.Item name="name" label="姓名" rules={[{ required: true, message: "请输入姓名" }]}>
          <Input autoComplete="off" />
        </Form.Item>
        <Form.Item
          name="email"
          label="邮箱"
          rules={[
            { required: true, message: "请输入邮箱" },
            { type: "email", message: "邮箱格式不正确" },
          ]}
        >
          <Input autoComplete="off" />
        </Form.Item>
        <Form.Item
          name="password"
          label="初始密码"
          rules={[
            { required: true, message: "请输入初始密码" },
            { min: 8, message: "密码至少 8 位" },
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <Footer onCancel={onClose} onSubmit={() => form.submit()} busy={busy} label="确认创建" />
        </div>
      </Form>
    </Modal>
  );
}

/** 禁用账号：原因走应用内弹窗，替代原生 window.prompt。 */
export function BanUserDialog({
  row,
  onClose,
  onDone,
}: {
  row: AdminUserRow;
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const [form] = Form.useForm<{ reason?: string }>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(values: { reason?: string }): Promise<void> {
    setBusy(true);
    const message = await adminBanUser(row.id, values.reason?.trim() || undefined);
    setBusy(false);
    if (message) return setError(message);
    onDone(`已禁用 ${row.email}，相关会话已失效`);
  }

  return (
    <Modal open title="禁用账号" onCancel={onClose} destroyOnClose footer={null} width={480}>
      <Typography.Paragraph type="secondary">
        {row.name} · {row.email}
      </Typography.Paragraph>
      <Typography.Paragraph type="secondary">
        禁用后该账号立即无法登录，已有会话失效；可随时重新启用。
      </Typography.Paragraph>
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} />}
      <Form form={form} layout="vertical" onFinish={(values) => void submit(values)}>
        <Form.Item name="reason" label="禁用原因（可留空）">
          <Input autoComplete="off" />
        </Form.Item>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <Footer onCancel={onClose} onSubmit={() => form.submit()} busy={busy} label="确认禁用" danger />
        </div>
      </Form>
    </Modal>
  );
}

export function ResetPasswordDialog({
  row,
  onClose,
  onDone,
}: {
  row: AdminUserRow;
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const [form] = Form.useForm<{ password: string }>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(values: { password: string }): Promise<void> {
    setBusy(true);
    const message = await adminResetPassword(row.id, values.password);
    setBusy(false);
    if (message) return setError(message);
    onDone(`已重置 ${row.email} 的密码，旧会话已失效`);
  }

  return (
    <Modal open title="重置密码" onCancel={onClose} destroyOnClose footer={null} width={440}>
      <Typography.Paragraph type="secondary">{row.email}</Typography.Paragraph>
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} />}
      <Form form={form} layout="vertical" onFinish={(values) => void submit(values)}>
        <Form.Item
          name="password"
          label="新密码"
          rules={[
            { required: true, message: "请输入新密码" },
            { min: 8, message: "密码至少 8 位" },
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <Footer onCancel={onClose} onSubmit={() => form.submit()} busy={busy} label="确认重置" />
        </div>
      </Form>
    </Modal>
  );
}

export function DeleteUserDialog({
  row,
  onClose,
  onDone,
}: {
  row: AdminUserRow;
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const [form] = Form.useForm<{ email: string }>();
  const [preview, setPreview] = useState<UserDeletionPreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void adminPreviewDelete(row.id).then((result) => {
      if (result.data) setPreview(result.data);
      else setLoadError(result.message ?? "无法读取删除信息");
    });
  }, [row.id]);

  async function submit(values: { email: string }): Promise<void> {
    if (!preview) return;
    if (preview.reason) return setError(preview.reason);
    if (values.email.trim().toLowerCase() !== preview.user.email.toLowerCase())
      return setError("请输入完整邮箱确认");
    setBusy(true);
    const message = await adminDeleteUser(row.id, preview.requiresForce);
    setBusy(false);
    if (message) return setError(message);
    onDone(`已删除 ${row.email}${preview.requiresForce ? "，业务数据已清空" : ""}`);
  }

  return (
    <Modal open title="删除账号" onCancel={onClose} destroyOnClose footer={null} width={520}>
      {loadError && <Alert type="error" showIcon message={loadError} />}
      {!preview && !loadError && <Typography.Text type="secondary">正在读取数据量…</Typography.Text>}
      {preview && (
        <>
          <Typography.Paragraph type="secondary">
            {preview.user.name} · {preview.user.email}
          </Typography.Paragraph>
          {preview.reason ? (
            <Alert type="error" showIcon message={preview.reason} />
          ) : (
            <>
              <Typography.Paragraph type="secondary">
                个人空间 {preview.personalOrganizations.length} 个；事项 {preview.counts.items}、日志{" "}
                {preview.counts.logs}、检查 {preview.counts.reviews}、改进项 {preview.counts.actions}。
              </Typography.Paragraph>
              {preview.requiresForce && (
                <Alert
                  type="error"
                  showIcon
                  style={{ marginBottom: 12 }}
                  message="这会永久清空该用户的全部业务数据，无法恢复。请输入完整邮箱确认。"
                />
              )}
              {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} />}
              <Form form={form} layout="vertical" onFinish={(values) => void submit(values)}>
                <Form.Item
                  name="email"
                  label="确认邮箱"
                  rules={[{ required: true, message: "请输入完整邮箱" }]}
                >
                  <Input autoComplete="off" />
                </Form.Item>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                  <Footer
                    onCancel={onClose}
                    onSubmit={() => form.submit()}
                    busy={busy}
                    label={preview.requiresForce ? "强制删除" : "确认删除"}
                    danger
                  />
                </div>
              </Form>
            </>
          )}
          {preview.reason && (
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <Button onClick={onClose}>关闭</Button>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}