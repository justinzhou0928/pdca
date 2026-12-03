import { useState } from "react";
import { Alert, Button, Card, Flex, Typography } from "antd";
import { startCasdoorLogin } from "../api/auth";
import { WheelMark } from "../components/WheelMark";

export function LoginPage() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleCasdoor(): Promise<void> {
    setBusy(true);
    const message = await startCasdoorLogin();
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
              <Typography.Text type="secondary">登录项目工作台</Typography.Text>
            </div>
          </Flex>

          {error && <Alert type="error" showIcon message={error} />}

          <Button type="primary" size="large" block loading={busy} onClick={() => void handleCasdoor()}>
            使用 Casdoor 登录
          </Button>

          <Typography.Text type="secondary">
            账号由统一身份平台 Casdoor 管理，不支持在本站自助注册。
          </Typography.Text>
        </Flex>
      </Card>
    </Flex>
  );
}
