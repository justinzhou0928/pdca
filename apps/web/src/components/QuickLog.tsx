import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "../api/client";
import { invalidateItemViews } from "../lib/cache";

/** Do 阶段就地记执行记录：不离开列表就能把「刚做了什么」落下来。 */
export function QuickLog({ itemId }: { itemId: number }) {
  const queryClient = useQueryClient();
  const [content, setContent] = useState("");
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (text: string) => api.addLog(itemId, { content: text, minutes: null }),
    onSuccess: () => {
      setContent("");
      setError(null);
      invalidateItemViews(queryClient, itemId);
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : "记录失败，请重试");
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const trimmed = content.trim();
    if (trimmed.length === 0) {
      setError("先写一句做了什么");
      return;
    }
    mutation.mutate(trimmed);
  }

  return (
    <form className="log-form quick-log" onSubmit={handleSubmit}>
      <div className="field">
        <label className="field__label" htmlFor={`quick-log-${itemId}`}>
          记一笔执行
        </label>
        <textarea
          id={`quick-log-${itemId}`}
          rows={2}
          value={content}
          onChange={(event) => setContent(event.target.value)}
          placeholder="做了什么，推进到哪一步"
        />
      </div>

      <div className="log-form__foot">
        {error ? <p className="error">{error}</p> : <span />}
        <button
          type="submit"
          className="btn btn--line btn--sm"
          disabled={mutation.isPending}
        >
          {mutation.isPending ? "保存中" : "记一笔"}
        </button>
      </div>
    </form>
  );
}
