import { Button, Flex, Typography } from "antd";
import { PlusOutlined } from "@ant-design/icons";

interface PageHeaderProps {
  title: string;
  note: string;
  onQuickAdd: () => void;
}

/** 页面标题区：标题/说明 + 新建事项，统一用 Ant Design 排版与按钮。 */
export function PageHeader({ title, note, onQuickAdd }: PageHeaderProps) {
  return (
    <Flex className="page-head" justify="space-between" align="flex-start" gap={16} wrap>
      <div className="page-head__text">
        <Typography.Title level={4} className="page-head__title">
          {title}
        </Typography.Title>
        <Typography.Text type="secondary">{note}</Typography.Text>
      </div>
      <Button
        type="primary"
        icon={<PlusOutlined />}
        onClick={onQuickAdd}
        aria-keyshortcuts="N"
        title="新建事项（快捷键 N）"
      >
        新建事项
      </Button>
    </Flex>
  );
}