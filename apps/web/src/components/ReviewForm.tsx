import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import type { ItemDetail, ReviewOutcome, SubmitReviewInput } from "@pdca/shared";
import { ApiError, api } from "../api/client";
import { invalidateItemViews } from "../lib/cache";
import { newTaskRow, OUTCOME_OPTIONS, type TaskRow } from "./review-form-data";

interface ReviewFormProps {
  item: ItemDetail;
  disabled?: boolean;
  disabledHint?: string;
}

export function ReviewForm({ item, disabled = false, disabledHint }: ReviewFormProps) {
  const itemId = item.id;
  const queryClient = useQueryClient();
  const [achieved, setAchieved] = useState<boolean | null>(null);
  const [evidence, setEvidence] = useState("");
  const [gap, setGap] = useState("");
  const [reason, setReason] = useState("");
  const [nextAction, setNextAction] = useState("");
  const [outcome, setOutcome] = useState<ReviewOutcome | null>(null);
  const [due, setDue] = useState(dayjs().add(7, "day").format("YYYY-MM-DD"));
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

      if (result.review.achieved) {
        setNotice("已达成，事项转为完成。");
      } else if (result.review.outcome === "carryOver") {
        setNotice(`已生成 ${result.carriedItems.length} 条下一轮事项，原事项已归档。`);
      } else if (result.review.outcome === "continue") {
        setNotice(`已继续，新截止 ${dayjs(result.item.dueAt ?? undefined).format("MM-DD HH:mm")}。`);
      } else {
        setNotice("已放弃并归档，历史记录保留。");
      }

      invalidateItemViews(queryClient, itemId);
    },
    onError: (err) => {
      setNotice(null);
      setError(err instanceof ApiError ? err.message : "检查提交失败，请重试");
    },
  });

  function updateTask(key: number, patch: Partial<TaskRow>): void {
    setTasks((current) =>
      current.map((task) => (task.key === key ? { ...task, ...patch } : task)),
    );
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setNotice(null);

    if (achieved === null) {
      setError("请先选择是否达成");
      return;
    }

    if (achieved) {
      if (evidence.trim().length === 0) {
        setError("达成时必须填写实际结果");
        return;
      }
      mutation.mutate({
        achieved: true,
        evidence: evidence.trim(),
        nextAction: nextAction.trim() || null,
      });
      return;
    }

    if (gap.trim().length === 0 && reason.trim().length === 0) {
      setError("未达成时，偏差和原因至少填写一项");
      return;
    }

    if (outcome === null) {
      setError("请选择未达成的处置");
      return;
    }

    if (outcome !== "abandon") {
      if (!due) {
        setError("请选择下一轮截止时间");
        return;
      }
      if (dayjs(due).endOf("day").valueOf() <= Date.now()) {
        setError("下一轮截止时间必须晚于当前时间");
        return;
      }
    }

    if (outcome === "carryOver") {
      const rows = tasks
        .map((task) => ({
          title: task.title.trim(),
          goal: task.goal.trim() ? task.goal.trim() : null,
        }))
        .filter((task) => task.title.length > 0);

      if (rows.length === 0) {
        setError("至少保留一条有标题的下一轮事项");
        return;
      }

      mutation.mutate({
        achieved: false,
        gap: gap.trim() || null,
        reason: reason.trim() || null,
        nextAction: nextAction.trim() || null,
        outcome: "carryOver",
        dueAt: dayjs(due).endOf("day").valueOf(),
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
      dueAt: outcome === "continue" ? dayjs(due).endOf("day").valueOf() : undefined,
    });
  }

  if (disabled) {
    return (
      <div>
        {notice && <p className="notice">{notice}</p>}
        <p className="section__empty">{disabledHint ?? "当前事项不可检查。"}</p>
      </div>
    );
  }

  const canSubmit =
    achieved === true
      ? evidence.trim().length > 0
      : achieved === false
        ? (gap.trim().length > 0 || reason.trim().length > 0) &&
          outcome !== null &&
          (outcome === "abandon" ||
            (due.length > 0 &&
              dayjs(due).endOf("day").valueOf() > Date.now() &&
              (outcome !== "carryOver" || tasks.some((task) => task.title.trim().length > 0))))
        : false;

  return (
    <form className="review-form" onSubmit={handleSubmit}>
      <fieldset className="review-form__verdict">
        <legend className="field__label">是否达成预期结果</legend>
        <div className="segmented">
          <label
            className={
              achieved === true ? "segmented__option segmented__option--on" : "segmented__option"
            }
          >
            <input
              className="sr-only"
              type="radio"
              name={`achieved-${itemId}`}
              checked={achieved === true}
              onChange={() => {
                setAchieved(true);
              }}
            />
            达成
          </label>
          <label
            className={
              achieved === false ? "segmented__option segmented__option--on" : "segmented__option"
            }
          >
            <input
              className="sr-only"
              type="radio"
              name={`achieved-${itemId}`}
              checked={achieved === false}
              onChange={() => {
                setAchieved(false);
              }}
            />
            未达成
          </label>
        </div>
      </fieldset>

      {achieved === true && (
        <>
          <div className="field">
            <label className="field__label" htmlFor="review-evidence">
              实际结果
            </label>
            <textarea
              id="review-evidence"
              rows={2}
              value={evidence}
              onChange={(event) => setEvidence(event.target.value)}
              placeholder="填写实际完成的结果与证据"
            />
          </div>
          <p className="hint">
            达成后事项会标记为完成。若这次有可复用的做法，可以顺手沉淀成改进项。
          </p>

          <div className="field">
            <label className="field__label" htmlFor="review-next-achieved">
              经验 / 下一步（可选）
            </label>
            <textarea
              id="review-next-achieved"
              rows={2}
              value={nextAction}
              onChange={(event) => setNextAction(event.target.value)}
              placeholder="可复用的做法、标准或下一轮要试的改进"
            />
          </div>
        </>
      )}

      {achieved === false && (
        <>
          <div className="field">
            <label className="field__label" htmlFor="review-gap">
              偏差
            </label>
            <textarea
              id="review-gap"
              rows={2}
              value={gap}
              onChange={(event) => setGap(event.target.value)}
              placeholder="实际结果与预期的差距"
            />
          </div>

          <div className="field">
            <label className="field__label" htmlFor="review-reason">
              原因
            </label>
            <textarea
              id="review-reason"
              rows={2}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="分析造成偏差的原因"
            />
          </div>

          <div className="field">
            <label className="field__label" htmlFor="review-next">
              下一步
            </label>
            <textarea
              id="review-next"
              rows={2}
              value={nextAction}
              onChange={(event) => setNextAction(event.target.value)}
              placeholder="可沉淀为改进项，后续转为新事项"
            />
          </div>

          <fieldset className="review-form__outcome">
            <legend className="field__label">未达成的处置</legend>
            <div className="segmented">
              {OUTCOME_OPTIONS.map((option) => (
                <label
                  key={option.value}
                  className={
                    outcome === option.value
                      ? "segmented__option segmented__option--on"
                      : "segmented__option"
                  }
                >
                  <input
                    className="sr-only"
                    type="radio"
                    name={`outcome-${itemId}`}
                    checked={outcome === option.value}
                    onChange={() => setOutcome(option.value)}
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>

          {outcome !== null && outcome !== "abandon" && (
            <div className="field field--date">
              <label className="field__label" htmlFor="review-due">
                下一轮截止
              </label>
              <input
                id="review-due"
                type="date"
                value={due}
                onChange={(event) => setDue(event.target.value)}
              />
            </div>
          )}

          {outcome === "carryOver" && (
            <div className="review-form__tasks">
              {tasks.map((task, index) => (
                <div key={task.key} className="carry-row carry-row--stack">
                  <div className="field">
                    <label className="field__label" htmlFor={`review-task-${task.key}`}>
                      事项 {index + 1}
                    </label>
                    <input
                      id={`review-task-${task.key}`}
                      value={task.title}
                      onChange={(event) => updateTask(task.key, { title: event.target.value })}
                      placeholder="下一轮事项标题"
                    />
                  </div>

                  <div className="field">
                    <label className="field__label" htmlFor={`review-task-goal-${task.key}`}>
                      预期结果
                    </label>
                    <input
                      id={`review-task-goal-${task.key}`}
                      value={task.goal}
                      onChange={(event) => updateTask(task.key, { goal: event.target.value })}
                      placeholder="完成标准（可选）"
                    />
                  </div>

                  {tasks.length > 1 && (
                    <button
                      type="button"
                      className="btn btn--text"
                      onClick={() =>
                        setTasks((current) => current.filter((row) => row.key !== task.key))
                      }
                    >
                      移除
                    </button>
                  )}
                </div>
              ))}

              <button
                type="button"
                className="btn btn--line btn--sm"
                onClick={() => setTasks((current) => [...current, newTaskRow()])}
                disabled={tasks.length >= 5}
              >
                拆成两条
              </button>
            </div>
          )}

          {outcome === "abandon" && (
            <p className="hint">提交后原事项会归档，执行记录与检查历史保留。</p>
          )}

          <p className="hint">未达成时，偏差与原因至少填写一项；下一步将汇总为改进项。</p>
        </>
      )}

      {error && <p className="error">{error}</p>}
      {notice && <p className="notice">{notice}</p>}

      <button
        type="submit"
        className="btn btn--solid review-form__submit"
        disabled={mutation.isPending || !canSubmit}
      >
        {mutation.isPending ? "提交中" : "提交检查"}
      </button>
      {!canSubmit && <p className="hint">选好结果并填完必填项后即可提交。</p>}
    </form>
  );
}
