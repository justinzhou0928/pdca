import type { ReactNode } from "react";
import { Card, Space, Tag, Typography } from "antd";
import type { ItemDetail } from "@pdca/shared";
import { LogList } from "./LogList";

interface Props {
  item: ItemDetail;
  editable: boolean;
  input?: ReactNode;
}

export function ItemLogPanel({ item, editable, input }: Props) {
  return (
    <Card
      size="small"
      className="detail-logs"
      title={
        <Space>
          <Tag color="green">D</Tag>执行记录
        </Space>
      }
      extra={<Typography.Text type="secondary">{item.logs.length} 条</Typography.Text>}
    >
      {input && <div className="detail-logs__form">{input}</div>}
      <div className="detail-logs__scroll">
        <LogList itemId={item.id} logs={item.logs} editable={editable} />
      </div>
    </Card>
  );
}
