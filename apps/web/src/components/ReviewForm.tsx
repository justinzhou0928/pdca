import { useState } from "react";
import { Alert, Button, DatePicker, Divider, Flex, Input, Radio, Space, Typography } from "antd";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import dayjs, { type Dayjs } from "dayjs";
import type { ItemDetail, ReviewOutcome, SubmitReviewInput } from "@pdca/shared";
import { ApiError, api } from "../api/client";
import { invalidateItemViews } from "../lib/cache";
import { newTaskRow, OUTCOME_OPTIONS, type TaskRow } from "./review-form-data";

interface ReviewFormProps {
  item: ItemDetail;
  disabled?: boolean;
  disabledHint?: string;
  onSuccess?: (notice: string) => void;
}

/** 检查表单：保持原有校验与提交语义，控件改为 Ant Design。 */
export function ReviewForm({ item, disabled = false, disabledHint, onSuccess }: ReviewFormProps) {
  const itemId = item.id;
  const queryClient = useQueryClient();
  const [achieved, setAchieved] = useState<boolean | null>(null);
  const [evidence, setEvidence] = useState("");
  const [gap, setGap] = useState("");
  const [reason, setReason] = useState("");
  const [nextAction, setNextAction] = useState("");
  const [outcome, setOutcome] = useState<ReviewOutcome | null>(null);
  const [due, setDue] = useState<Dayjs>(dayjs().add(7, "day"));
  const [tasks, setTasks] = useState<TaskRow[]>([newTaskRow(item.title, item.goal ?? "")]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (input: SubmitReviewInput) => api.submitReview(itemId, input),
    onSuccess: (result) => {
      setAchieved(null);
      setEvidence("");
      setGap("");
      setReason("");
      setNextAction("");
      setOutcome(null);
      setTasks([newTaskRow(item.title, item.goal ?? "")]);
      setError(null);

      let nextNotice: string;
      if (result.review.achieved) nextNotice = "已达成，事项转为完成。";
      else if (result.review.outcome === "carryOver")
        nextNotice = `已生成 ${result.carriedItems.length} 条下一轮事项，原事项已归档。`;
      else if (result.review.outcome === "continue")
        nextNotice = `已继续，新截止 ${dayjs(result.item.dueAt ?? undefined).format("MM-DD HH:mm")}。`;
      else nextNotice = "已放弃并归档，历史记录保留。";

      setNotice(nextNotice);
      onSuccess?.(nextNotice);

      invalidateItemViews(queryClient, itemId);
    },
    onError: (err) => {
      setNotice(null);
      setError(err instanceof ApiError ? err.message : "检查提交失败，请重试");
    },
  });

  function updateTask(key: number, patch: Partial<TaskRow>): void {
    setTasks((current) => current.map((task) => (task.key === key ? { ...task, ...patch } : task)));
  }

  function handleSubmit(): void {
    setNotice(null);

    if (achieved === null) return setError("请先选择是否达成");
    if (achieved) {
      if (evidence.trim().length === 0) return setError("达成时必须填写实际结果");
      mutation.mutate({
        achieved: true,
        evidence: evidence.trim(),
        nextAction: nextAction.trim() || null,
      });
      return;
    }

    if (gap.trim().length === 0 && reason.trim().length === 0)
      return setError("未达成时，偏差和原因至少填写一项");
    if (outcome === null) return setError("请选择未达成的处置");
    if (outcome !== "abandon" && due.endOf("day").valueOf() <= Date.now())
      return setError("下一轮截止时间必须晚于当前时间");

    if (outcome === "carryOver") {
      const rows = tasks
        .map((task) => ({
          title: task.title.trim(),
          goal: task.goal.trim() ? task.goal.trim() : null,
        }))
        .filter((task) => task.title.length > 0);
      if (rows.length === 0) return setError("至少保留一条有标题的下一轮事项");
      mutation.mutate({
        achieved: false,
        gap: gap.trim() || null,
        reason: reason.trim() || null,
        nextAction: nextAction.trim() || null,
        outcome: "carryOver",
        dueAt: due.endOf("day").valueOf(),
        tasks: rows,
      });
      return;
    }

    mutation.mutate({
      achieved: false,
      gap: gap.trim() || null,
      reason: reason.trim() || null,
      nextAction: nextAction.trim() || null,
      outcome,
      dueAt: outcome === "continue" ? due.endOf("day").valueOf() : undefined,
    });
  }

  if (disabled) {
    return (
      <Flex vertical gap={8}>
        {notice && <Alert type="success" showIcon message={notice} />}
        <Typography.Text type="secondary">{disabledHint ?? "当前事项不可检查。"}</Typography.Text>
      </Flex>
    );
  }

  const canSubmit =
    achieved === true
      ? evidence.trim().length > 0
      : achieved === false
        ? (gap.trim().length > 0 || reason.trim().length > 0) &&
          outcome !== null &&
          (outcome === "abandon" ||
            (due.endOf("day").valueOf() > Date.now() &&
              (outcome !== "carryOver" || tasks.some((task) => task.title.trim().length > 0))))
        : false;

  return (
    <Flex vertical gap={12} className="review-form">
      <div>
        <Typography.Text type="secondary">是否达成预期结果</Typography.Text>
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

      {achieved === true && (
        <>
          <div>
            <Typography.Text type="secondary">实际结果</Typography.Text>
            <Input.TextArea
              rows={2}
              aria-label="实际结果"
              value={evidence}
              onChange={(event) => setEvidence(event.target.value)}
              placeholder="填写实际完成的结果与证据"
              style={{ marginTop: 6 }}
            />
          </div>
          <Typography.Text type="secondary">
            达成后事项会标记为完成。若有可复用的做法，可顺手沉淀成改进项。
          </Typography.Text>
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
        </>
      )}

      {achieved === false && (
        <>
          <div>
            <Typography.Text type="secondary">偏差</Typography.Text>
            <Input.TextArea
              rows={2}
              aria-label="偏差"
              value={gap}
              onChange={(event) => setGap(event.target.value)}
              placeholder="实际结果与预期的差距"
              style={{ marginTop: 6 }}
            />
          </div>
          <div>
            <Typography.Text type="secondary">原因</Typography.Text>
            <Input.TextArea
              rows={2}
              aria-label="原因"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="分析造成偏差的原因"
              style={{ marginTop: 6 }}
            />
          </div>
          <div>
            <Typography.Text type="secondary">下一步</Typography.Text>
            <Input.TextArea
              rows={2}
              aria-label="下一步"
              value={nextAction}
              onChange={(event) => setNextAction(event.target.value)}
              placeholder="可沉淀为改进项，后续转为新事项"
              style={{ marginTop: 6 }}
            />
          </div>

          <div>
            <Typography.Text type="secondary">未达成的处置</Typography.Text>
            <div style={{ marginTop: 6 }}>
              <Radio.Group
                value={outcome ?? undefined}
                onChange={(event) => setOutcome(event.target.value as ReviewOutcome)}
                optionType="button"
                buttonStyle="solid"
                options={OUTCOME_OPTIONS.map((option) => ({
                  label: option.label,
                  value: option.value,
                }))}
              />
            </div>
          </div>

          {outcome !== null && outcome !== "abandon" && (
            <div>
              <Typography.Text type="secondary">下一轮截止</Typography.Text>
              <div style={{ marginTop: 6 }}>
                <DatePicker
                  value={due}
                  aria-label="下一轮截止"
                  onChange={(value) => value && setDue(value)}
                  style={{ width: 180 }}
                />
              </div>
            </div>
          )}

          {outcome === "carryOver" && (
            <>
              <Divider style={{ margin: "4px 0" }}>拆成下一轮事项</Divider>
              {tasks.map((task, index) => (
                <Space.Compact block key={task.key}>
                  <Input
                    value={task.title}
                    onChange={(event) => updateTask(task.key, { title: event.target.value })}
                    placeholder={`事项 ${index + 1} 标题`}
                  />
                  <Input
                    value={task.goal}
                    onChange={(event) => updateTask(task.key, { goal: event.target.value })}
                    placeholder="预期结果（可选）"
                  />
                  {tasks.length > 1 && (
                    <Button
                      type="text"
                      danger
                      onClick={() =>
                        setTasks((current) => current.filter((row) => row.key !== task.key))
                      }
                    >
                      移除
                    </Button>
                  )}
                </Space.Compact>
              ))}
              <Button
                size="small"
                disabled={tasks.length >= 5}
                onClick={() => setTasks((current) => [...current, newTaskRow()])}
              >
                拆成两条
              </Button>
            </>
          )}

          {outcome === "abandon" && (
            <Typography.Text type="secondary">
              提交后原事项会归档，执行记录与检查历史保留。
            </Typography.Text>
          )}
          <Typography.Text type="secondary">
            未达成时，偏差与原因至少填写一项；下一步将汇总为改进项。
          </Typography.Text>
        </>
      )}

      {error && <Alert type="error" showIcon message={error} />}
      {notice && !onSuccess && <Alert type="success" showIcon message={notice} />}

      <Button type="primary" disabled={!canSubmit} loading={mutation.isPending} onClick={handleSubmit}>
        提交检查
      </Button>
      {!canSubmit && (
        <Typography.Text type="secondary">选好结果并填完必填项后即可提交。</Typography.Text>
      )}
    </Flex>
  );
}
