import { useState } from "react";
import { Alert, Button, Flex, Input, Radio, Typography } from "antd";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ItemDetail, SubmitReviewInput } from "@pdca/shared";
import { ApiError, api } from "../api/client";
import { invalidateItemViews } from "../lib/cache";

interface ReviewFormProps {
  item: ItemDetail;
  disabled?: boolean;
  disabledHint?: string;
  onSuccess?: (notice: string) => void;
  /** 方案全部完成时抽屉传入：默认选中「达成」并预填实际结果，用户可改。 */
  recommendAchieved?: boolean;
  suggestedEvidence?: string;
}

/** 检查表单：达成与未达成共用同一套字段，只记录实际结果和可选的经验/下一步。 */
export function ReviewForm({
  item,
  disabled = false,
  disabledHint,
  onSuccess,
  recommendAchieved = false,
  suggestedEvidence,
}: ReviewFormProps) {
  const itemId = item.id;
  const queryClient = useQueryClient();
  const [achieved, setAchieved] = useState<boolean | null>(recommendAchieved ? true : null);
  const [evidence, setEvidence] = useState(suggestedEvidence ?? "");
  const [nextAction, setNextAction] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (input: SubmitReviewInput) => api.submitReview(itemId, input),
    onSuccess: (result) => {
      setAchieved(null);
      setEvidence("");
      setNextAction("");
      setError(null);

      const nextNotice = result.review.achieved
        ? "已达成，事项转为完成。"
        : "已记录未达成检查，事项继续执行。";
      setNotice(nextNotice);
      onSuccess?.(nextNotice);
      invalidateItemViews(queryClient, itemId);
    },
    onError: (err) => {
      setNotice(null);
      setError(err instanceof ApiError ? err.message : "检查提交失败，请重试");
    },
  });

  if (disabled) {
    return (
      <Flex vertical gap={8}>
        {notice && <Alert type="success" showIcon message={notice} />}
        <Typography.Text type="secondary">{disabledHint ?? "当前事项不可检查。"}</Typography.Text>
      </Flex>
    );
  }

  const canSubmit = achieved !== null && evidence.trim().length > 0;

  return (
    <Flex vertical gap={12} className="review-form">
      <div>
        <Typography.Text type="secondary">本轮检查结果</Typography.Text>
        <div style={{ marginTop: 6 }}>
          <Radio.Group
            className="review-result-choice"
            value={achieved ?? undefined}
            onChange={(event) => setAchieved(event.target.value as boolean)}
            optionType="button"
            buttonStyle="solid"
            options={[
              { label: "达成", value: true },
              { label: "未达成", value: false },
            ]}
          />
        </div>
      </div>

      <div>
        <Typography.Text type="secondary">实际结果</Typography.Text>
        <Input.TextArea
          rows={2}
          aria-label="实际结果"
          value={evidence}
          onChange={(event) => setEvidence(event.target.value)}
          placeholder="填写实际完成的结果或未达成的现状"
          style={{ marginTop: 6 }}
        />
      </div>

      <div>
        <Typography.Text type="secondary">经验 / 下一步（可选）</Typography.Text>
        <Input.TextArea
          rows={2}
          aria-label="下一步"
          value={nextAction}
          onChange={(event) => setNextAction(event.target.value)}
          placeholder="可复用的做法、标准或下一轮要试的改进"
          style={{ marginTop: 6 }}
        />
      </div>

      {error && <Alert type="error" showIcon message={error} />}
      {notice && !onSuccess && <Alert type="success" showIcon message={notice} />}

      <Button
        type="primary"
        disabled={!canSubmit}
        loading={mutation.isPending}
        onClick={() =>
          mutation.mutate({
            achieved: achieved as boolean,
            evidence: evidence.trim(),
            nextAction: nextAction.trim() || null,
          })
        }
      >
        提交检查
      </Button>
      {!canSubmit && (
        <Typography.Text type="secondary">选好结果并填写实际结果后即可提交。</Typography.Text>
      )}
    </Flex>
  );
}