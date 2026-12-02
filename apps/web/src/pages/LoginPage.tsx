import { useEffect, useState } from "react";
import { Alert, Button, Card, Divider, Flex, Form, Input, Spin, Typography } from "antd";
import { useAuth } from "../lib/auth";
import { getAuthMode, startCasdoorLogin, type AuthMode } from "../api/auth";
import { WheelMark } from "../components/WheelMark";

type Values = { email: string; password: string };

export function LoginPage() {
  const { signInWith } = useAuth();
  const [mode, setMode] = useState<AuthMode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void getAuthMode().then((next) => {
      if (alive) setMode(next);
    });
    return () => {
      alive = false;
    };
  }, []);

  async function handleCasdoor(): Promise<void> {
    setBusy(true);
    const message = await startCasdoorLogin();
    setBusy(false);
    setError(message);
  }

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

          {mode === null ? (
            <Flex justify="center" style={{ padding: "24px 0" }}>
              <Spin />
            </Flex>
          ) : (
            <>
              {mode.casdoor && (
                <Button type="primary" size="large" block loading={busy} onClick={() => void handleCasdoor()}>
                  使用 Casdoor 登录
                </Button>
              )}

              {mode.casdoor && mode.local && <Divider plain>本地应急登录</Divider>}

              {mode.local && (
                <Form<Values> layout="vertical" onFinish={(values) => void handleFinish(values)}>
                  <Form.Item
                    name="email"
                    label="邮箱"
                    rules={[
                      { required: true, message: "请输入邮箱" },
                      { type: "email", message: "邮箱格式不正确" },
                    ]}
                  >
                    <Input autoComplete="username" placeholder="name@example.com" />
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
              )}

              {!mode.casdoor && !mode.local && (
                <Alert
                  type="warning"
                  showIcon
                  message="登录方式未配置"
                  description="请在 .env.local 配置 CASDOOR_URL / CLIENT_ID / CLIENT_SECRET，或临时设置 AUTH_LOCAL_LOGIN=1。"
                />
              )}

              <Typography.Text type="secondary">
                {mode.casdoor
                  ? "账号由统一身份平台 Casdoor 管理，不支持在本站自助注册。"
                  : "账号由管理员创建，不支持自助注册。"}
              </Typography.Text>
            </>
          )}
        </Flex>
      </Card>
    </Flex>
  );
}