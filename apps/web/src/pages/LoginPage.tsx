import { useState } from "react";
import { Alert, Button, Card, Flex, Form, Input, Typography } from "antd";
import { useAuth } from "../lib/auth";
import { WheelMark } from "../components/WheelMark";

type Values = { email: string; password: string };

export function LoginPage() {
  const { signInWith } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleFinish(values: Values): Promise<void> {
    setBusy(true);
    const message = await signInWith(values.email.trim(), values.password);
    setBusy(false);
    setError(message);
  }

  return (
    <Flex align="center" justify="center" style={{ minHeight: "100vh", padding: 24 }}>
      <Card style={{ width: 400 }}>
        <Flex vertical gap={16}>
          <Flex align="center" gap={10}>
            <WheelMark active={-1} size={40} />
            <div>
              <Typography.Title level={4} style={{ margin: 0 }}>
                PDCA
              </Typography.Title>
              <Typography.Text type="secondary">登录个人工作台</Typography.Text>
            </div>
          </Flex>

          {error && <Alert type="error" showIcon message={error} />}

          <Form<Values> layout="vertical" onFinish={(values) => void handleFinish(values)}>
            <Form.Item
              name="email"
              label="邮箱"
              rules={[
                { required: true, message: "请输入邮箱" },
                { type: "email", message: "邮箱格式不正确" },
              ]}
            >
              <Input autoComplete="username" placeholder="name@example.com" autoFocus />
            </Form.Item>
            <Form.Item
              name="password"
              label="密码"
              rules={[{ required: true, message: "请输入密码" }]}
            >
              <Input.Password autoComplete="current-password" placeholder="请输入密码" />
            </Form.Item>
            <Button type="primary" htmlType="submit" block loading={busy}>
              登录
            </Button>
          </Form>

          <Typography.Text type="secondary">
            账号由管理员创建，不支持自助注册；忘记密码请联系管理员重置。
          </Typography.Text>
        </Flex>
      </Card>
    </Flex>
  );
}