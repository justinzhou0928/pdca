import { useState, type ReactNode } from "react";
import { Card, Segmented, Space, Tag, Typography } from "antd";
import type { ItemDetail } from "@pdca/shared";
import { LogList } from "./LogList";

interface Props {
  item: ItemDetail;
  editable: boolean;
  input?: ReactNode;
}

type LogFilter = "all" | "manual" | "node";

/** D：执行记录。新增输入置顶；自动留痕（kind=node）带标签且可筛选。 */
export function ItemLogPanel({ item, editable, input }: Props) {
  const [filter, setFilter] = useState<LogFilter>("all");
  const hasNodeLogs = item.logs.some((log) => log.kind === "node");
  const visible =
    filter === "all" ? item.logs : item.logs.filter((log) => log.kind === filter);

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
      {hasNodeLogs && (
        <div className="detail-logs__filter">
          <Segmented
            size="small"
            value={filter}
            onChange={(value) => setFilter(value as LogFilter)}
            options={[
              { label: "全部", value: "all" },
              { label: "手动", value: "manual" },
              { label: "节点", value: "node" },
            ]}
          />
        </div>
      )}
      <div className="detail-logs__scroll">
        <LogList itemId={item.id} logs={visible} editable={editable} />
      </div>
    </Card>
  );
}
