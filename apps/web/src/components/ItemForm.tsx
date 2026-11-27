import { useState, type FormEvent } from "react";
import dayjs from "dayjs";
import type { Priority } from "@pdca/shared";
import { PRIORITY_TEXT } from "../lib/labels";

export interface ItemFormInput {
  title: string;
  goal: string | null;
  priority: Priority;
  dueAt: number | null;
  tags: string[];
}

interface ItemFormProps {
  initial?: {
    title?: string;
    goal?: string | null;
    priority?: Priority;
    dueAt?: number | null;
    tags?: string[];
  };
  submitLabel: string;
  busy?: boolean;
  error?: string | null;
  compact?: boolean;
  onSubmit: (input: ItemFormInput) => void;
  onCancel: () => void;
}

/** 新建与编辑共用一套字段，避免两处校验/日期口径慢慢分叉。 */
export function ItemForm({
  initial,
  submitLabel,
  busy = false,
  error,
  compact = false,
  onSubmit,
  onCancel,
}: ItemFormProps) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [goal, setGoal] = useState(initial?.goal ?? "");
  const [priority, setPriority] = useState<Priority>(initial?.priority ?? 2);
  const [due, setDue] = useState(
    initial?.dueAt ? dayjs(initial.dueAt).format("YYYY-MM-DD") : "",
  );
  const [tags, setTags] = useState((initial?.tags ?? []).join(" "));
  const [localError, setLocalError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const trimmed = title.trim();
    if (trimmed.length === 0) {
      setLocalError("标题不能为空");
      return;
    }

    const tagList = tags
      .split(/[,，、\s]+/)
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0);

    setLocalError(null);
    onSubmit({
      title: trimmed,
      goal: goal.trim() ? goal.trim() : null,
      priority,
      dueAt: due ? dayjs(due).endOf("day").valueOf() : null,
      tags: tagList,
    });
  }

  return (
    <form className="item-form" onSubmit={handleSubmit}>
      <div className="field">
        <label className="field__label" htmlFor="item-title">
          标题
        </label>
        <input
          id="item-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="这件事要达成什么"
          autoComplete="off"
          autoFocus
        />
      </div>

      <details
        className={compact ? "item-form__more" : "item-form__more item-form__more--static"}
        open={!compact}
      >
        <summary className="item-form__more-summary">
          更多设置（预期结果、截止、优先级、标签）
        </summary>

        <div className="field">
        <label className="field__label" htmlFor="item-goal">
          预期结果
        </label>
        <textarea
          id="item-goal"
          rows={2}
          value={goal}
          onChange={(event) => setGoal(event.target.value)}
          placeholder="完成标准（可选），检查时用来对照"
        />
      </div>

      <div className="item-form__grid">
        <div className="field">
          <label className="field__label" htmlFor="item-due">
            截止
          </label>
          <input
            id="item-due"
            type="date"
            value={due}
            onChange={(event) => setDue(event.target.value)}
          />
        </div>

        <div className="field">
          <label className="field__label" htmlFor="item-priority">
            优先级
          </label>
          <select
            id="item-priority"
            value={priority}
            onChange={(event) => setPriority(Number(event.target.value) as Priority)}
          >
            {([1, 2, 3] as const).map((value) => (
              <option key={value} value={value}>
                {PRIORITY_TEXT[value]}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="item-tags">
            标签
          </label>
          <input
            id="item-tags"
            value={tags}
            onChange={(event) => setTags(event.target.value)}
            placeholder="空格分隔（可选）"
            autoComplete="off"
          />
        </div>
      </div>
      </details>

      {(localError ?? error) && <p className="error">{localError ?? error}</p>}

      <div className="item-form__actions">
        <button type="button" className="btn btn--line" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="btn btn--solid" disabled={busy}>
          {busy ? "保存中" : submitLabel}
        </button>
      </div>
    </form>
  );
}
