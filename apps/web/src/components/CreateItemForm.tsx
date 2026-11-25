import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import type { Priority } from "@pdca/shared";
import { ApiError, api } from "../api/client";
import { invalidateItemViews } from "../lib/cache";
import { PRIORITY_TEXT } from "../lib/labels";

/** 默认值摘要：让「不填就走默认」不再隐形。 */
function summarize(due: string, priority: Priority, tags: string): string {
  const day = due ? (dayjs(due).isSame(dayjs(), "day") ? "今日到期" : `${dayjs(due).format("M月D日")}到期`) : "不设截止";
  const tagHint = tags.trim() ? ` · #${tags.trim().split(/[,，、\s]+/).filter(Boolean).join(" #")}` : "";
  return `${day} · 优先级${PRIORITY_TEXT[priority]}${tagHint}`;
}

export function CreateItemForm() {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [goal, setGoal] = useState("");
  const [due, setDue] = useState(dayjs().format("YYYY-MM-DD"));
  const [priority, setPriority] = useState<Priority>(2);
  const [tags, setTags] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: api.createItem,
    onSuccess: async () => {
      setTitle("");
      setGoal("");
      setTags("");
      setError(null);
      // 首屏列表请求可能还在进行中；invalidate 与 refetch 都会复用在途请求，
      // 于是拿回的是插入前的快照。先真正取消，再失效，才能拿到含新事项的结果。
      await queryClient.cancelQueries({ queryKey: ["items"] });
      invalidateItemViews(queryClient);
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : "创建失败，请重试");
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const trimmedTitle = title.trim();

    if (trimmedTitle.length === 0) {
      setError("标题不能为空");
      return;
    }

    const tagList = tags
      .split(/[,，、\s]+/)
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0);

    mutation.mutate({
      title: trimmedTitle,
      goal: goal.trim() ? goal.trim() : null,
      priority,
      dueAt: due ? dayjs(due).endOf("day").valueOf() : null,
      tags: tagList,
    });
  }

  return (
    <form className="composer" onSubmit={handleSubmit}>
      <div className="composer__primary">
        <input
          className="composer__input"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="写下一件要做的事"
          aria-label="事项标题"
          autoComplete="off"
        />
        <button type="submit" className="btn btn--solid composer__submit" disabled={mutation.isPending}>
          {mutation.isPending ? "记入中" : "记入"}
        </button>
      </div>

      <div className="composer__foot">
        <button
          type="button"
          className="composer__toggle"
          aria-expanded={detailsOpen}
          aria-controls="composer-extra"
          onClick={() => setDetailsOpen((open) => !open)}
        >
          {detailsOpen ? "收起细节" : "补充细节"}
        </button>
        {!detailsOpen && <span className="composer__meta">{summarize(due, priority, tags)}</span>}
      </div>

      {detailsOpen && (
        <div className="composer__extra" id="composer-extra">
          <div className="field">
            <label className="field__label" htmlFor="new-goal">
              预期结果
            </label>
            <input
              id="new-goal"
              value={goal}
              onChange={(event) => setGoal(event.target.value)}
              placeholder="做到什么程度算完成"
              autoComplete="off"
            />
          </div>

          <div className="field">
            <label className="field__label" htmlFor="new-due">
              截止
            </label>
            <input
              id="new-due"
              type="date"
              value={due}
              onChange={(event) => setDue(event.target.value)}
            />
          </div>

          <div className="field">
            <label className="field__label" htmlFor="new-priority">
              优先级
            </label>
            <select
              id="new-priority"
              value={priority}
              onChange={(event) => setPriority(Number(event.target.value) as Priority)}
            >
              <option value={1}>高</option>
              <option value={2}>中</option>
              <option value={3}>低</option>
            </select>
          </div>

          <div className="field">
            <label className="field__label" htmlFor="new-tags">
              标签
            </label>
            <input
              id="new-tags"
              value={tags}
              onChange={(event) => setTags(event.target.value)}
              placeholder="空格分隔"
              autoComplete="off"
            />
          </div>
        </div>
      )}

      {error && <p className="error">{error}</p>}
    </form>
  );
}