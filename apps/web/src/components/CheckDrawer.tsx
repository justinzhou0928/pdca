import { useEffect, useState } from "react";
import { Alert, Collapse, Descriptions, Drawer, Flex, List, Space, Tag, Typography } from "antd";
import type { ItemDetail, PlanNode } from "@pdca/shared";
import { ReviewForm } from "./ReviewForm";
import { ActorLabel } from "./ActorLabel";
import { formatTime } from "../lib/format";

interface CheckDrawerProps {
  item: ItemDetail;
  open: boolean;
  onClose: () => void;
  tree: PlanNode[];
  onSuccess: (notice: string) => void;
  disabledHint?: string;
}

/**
 * C：检查抽屉。对照区（整体完成标准 + 方案进度 + 未完成方案）+ 检查表单 + 历史检查。
 * 全部方案完成时推荐「达成」并预填实际结果。
 */
export function CheckDrawer({
  item,
  open,
  onClose,
  tree,
  onSuccess,
  disabledHint,
}: CheckDrawerProps) {
  const [notice, setNotice] = useState<string | null>(null);
  const plans = tree.flatMap((node) => node.children ?? []);
  const total = plans.length;
  const doneCount = plans.filter((plan) => plan.done).length;
  const allDone = total > 0 && doneCount === total;
  const unfinished = tree
    .map((node) => ({ node, plans: (node.children ?? []).filter((plan) => !plan.done) }))
    .filter((group) => group.plans.length > 0);
  const canReview = item.status === "doing" && item.archivedAt === null;

  useEffect(() => {
    if (!open) setNotice(null);
  }, [open]);

  return (
    <Drawer
      className="check-drawer"
      title={
        <Space>
          <Tag color="gold">C</Tag>检查 · 对照方案与预期
        </Space>
      }
      placement="right"
      width={440}
      open={open}
      onClose={onClose}
      destroyOnClose
    >
      <Typography.Text type="secondary" strong style={{ fontSize: 12 }}>
        对照
      </Typography.Text>
      {item.goal ? (
        <div className="check-drawer__goal">
          <b>整体完成标准：</b>
          {item.goal}
        </div>
      ) : (
        <div className="check-drawer__goal check-drawer__goal--empty">未填写整体完成标准</div>
      )}

      {total > 0 ? (
        <div className="check-drawer__progress">
          <Typography.Text type="secondary">方案进度 {doneCount} / {total}</Typography.Text>
          {allDone ? (
            <Alert
              type="success"
              showIcon
              message={`全部 ${total} 条方案已完成，建议确认「达成」`}
              style={{ marginTop: 8 }}
            />
          ) : (
            <ul className="check-drawer__unfinished">
              {unfinished.map(({ node, plans: pending }) => (
                <li key={node.id}>
                  <Typography.Text type="warning">
                    {node.title}：{pending.map((plan) => plan.title).join("、")}
                  </Typography.Text>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <Typography.Text type="secondary" style={{ display: "block", margin: "8px 0" }}>
          该事项未拆方案与节点，直接对照整体完成标准检查。
        </Typography.Text>
      )}

      {canReview ? (
        <div className="check-drawer__form">
          <ReviewForm
            item={item}
            recommendAchieved={allDone}
            suggestedEvidence={allDone ? `全部 ${total} 条方案已完成` : undefined}
            onSuccess={(message) => {
              setNotice(message);
              onSuccess(message);
              if (message.includes("已达成")) onClose();
            }}
          />
        </div>
      ) : (
        disabledHint && (
          <Alert type="info" showIcon message={disabledHint} style={{ margin: "12px 0" }} />
        )
      )}

      {notice && !canReview && (
        <Alert type="success" showIcon closable message={notice} onClose={() => setNotice(null)} />
      )}

      {item.reviews.length > 0 && (
        <Collapse
          ghost
          size="small"
          defaultActiveKey={item.status === "done" ? ["reviews"] : undefined}
          items={[
            {
              key: "reviews",
              label: `历史检查 ${item.reviews.length}`,
              children: (
                <List
                  dataSource={item.reviews}
                  renderItem={(review) => (
                    <List.Item>
                      <Flex vertical gap={6} style={{ width: "100%" }}>
                        <Space>
                          <Tag color={review.achieved ? "green" : "red"}>
                            {review.achieved ? "达成" : "未达成"}
                          </Tag>
                          <Typography.Text type="secondary">{formatTime(review.createdAt)}</Typography.Text>
                          <ActorLabel actor={review.createdBy} prefix="检查人 " />
                        </Space>
                        <Descriptions
                          size="small"
                          column={1}
                          items={[
                            { key: "evidence", label: "实际结果", children: review.evidence ?? "—" },
                            { key: "next", label: "下一步", children: review.nextAction ?? "—" },
                          ]}
                        />
                      </Flex>
                    </List.Item>
                  )}
                />
              ),
            },
          ]}
        />
      )}
    </Drawer>
  );
}
